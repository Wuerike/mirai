import AppKit
import CryptoKit
import Foundation
import ServiceManagement

private let label = "dev.mirai.desktop.update"
private let app = "/Applications/Mirai.app"
#if arch(arm64)
private let architecture = "arm64"
#elseif arch(x86_64)
private let architecture = "x64"
#endif

enum Failure: Error { case invalid, denied }

struct Configuration: Decodable {
    let teamID, publicKey, version, mode: String
    var peer: String {
        "anchor apple generic and certificate leaf[subject.OU] = \"\(teamID)\" and identifier \"MiraiUpdate\""
    }
}

struct Manifest: Decodable {
    struct Item: Decodable {
        let file, sha256, platform, arch: String
        let size: Int
    }
    let tag, keyId: String
    let schema: Int
    let packages: [Item]
}

@discardableResult
func run(_ program: String, _ args: [String]) throws -> String {
    let task = Process(), pipe = Pipe()
    task.executableURL = URL(fileURLWithPath: program)
    task.arguments = args
    task.environment = ["PATH": "/usr/bin:/usr/sbin:/bin:/sbin", "LC_ALL": "C"]
    task.standardInput = FileHandle.nullDevice
    task.standardOutput = pipe
    task.standardError = pipe
    try task.run()
    let output = pipe.fileHandleForReading.readDataToEndOfFile()
    task.waitUntilExit()
    guard task.terminationStatus == 0 else { throw Failure.invalid }
    return String(decoding: output, as: UTF8.self)
}

func configuration() throws -> Configuration {
    let url = URL(fileURLWithPath: app + "/Contents/Resources/app/desktop/update.json")
    let config = try JSONDecoder().decode(Configuration.self, from: Data(contentsOf: url))
    guard config.teamID.range(of: "^[A-Z0-9]{10}$", options: .regularExpression) != nil else { throw Failure.invalid }
    let team = "anchor apple generic and certificate leaf[subject.OU] = \"\(config.teamID)\""
    try run("/usr/bin/codesign", ["--verify", "--strict", "-R=\(team) and identifier \"dev.mirai.desktop\"", app])
    try run("/usr/bin/codesign", ["--verify", "--strict", "-R=\(config.peer)", app + "/Contents/MacOS/MiraiUpdate"])
    return config
}

func hex<D: Sequence>(_ bytes: D) -> String where D.Element == UInt8 {
    bytes.map { String(format: "%02x", $0) }.joined()
}

func apply(_ input: FileHandle, _ bytes: Data, _ signature: Data, _ config: Configuration) throws {
    let pem = config.publicKey.split(separator: "\n").filter { !$0.hasPrefix("-") }.joined()
    guard geteuid() == 0, bytes.count <= 65536, let der = Data(base64Encoded: pem),
          der.count == 44, hex(der.prefix(12)) == "302a300506032b6570032100" else { throw Failure.invalid }
    let key = try Curve25519.Signing.PublicKey(rawRepresentation: der.suffix(32))
    guard key.isValidSignature(signature, for: bytes) else { throw Failure.invalid }
    let release = try JSONDecoder().decode(Manifest.self, from: bytes)
    let version = String(release.tag.dropFirst())
    let items = release.packages.filter { $0.platform == "darwin" && $0.arch == architecture }
    guard release.schema == 1, release.keyId == hex(SHA256.hash(data: der)),
          release.tag.range(of: #"^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$"#, options: .regularExpression) != nil,
          version.compare(config.version, options: .numeric) == .orderedDescending,
          release.packages.count == 4, items.count == 1, let item = items.first,
          item.file == "Mirai-\(version)-macos-\(architecture).pkg", item.size > 0 else { throw Failure.invalid }

    var info = stat()
    guard fstat(input.fileDescriptor, &info) == 0, (info.st_mode & mode_t(S_IFMT)) == mode_t(S_IFREG),
          info.st_size == item.size else { throw Failure.invalid }
    let dir = "/private/var/tmp/dev.mirai.\(UUID().uuidString)"
    guard mkdir(dir, 0o700) == 0 else { throw Failure.invalid }
    defer { try? FileManager.default.removeItem(atPath: dir) }
    let file = dir + "/Mirai.pkg"
    let fd = open(file, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600)
    guard fd >= 0 else { throw Failure.invalid }
    let output = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
    var size = 0
    var digest = SHA256()
    while let chunk = try input.read(upToCount: 1024 * 1024), !chunk.isEmpty {
        size += chunk.count
        guard size <= item.size else { throw Failure.invalid }
        try output.write(contentsOf: chunk)
        digest.update(data: chunk)
    }
    try output.close()
    guard size == item.size, hex(digest.finalize()) == item.sha256.lowercased() else { throw Failure.invalid }
    let receipt = try run("/usr/sbin/pkgutil", ["--check-signature", file])
    guard receipt.split(separator: "\n").contains(where: {
        $0.contains("Developer ID Installer:") && $0.hasSuffix("(\(config.teamID))")
    }) else { throw Failure.invalid }
    try run("/usr/sbin/installer", ["-pkg", file, "-target", "/"])
}

@objc protocol UpdateProtocol {
    func install(_ input: FileHandle, manifest: Data, signature: Data, reply: @escaping (Bool) -> Void)
}

final class Daemon: NSObject, NSXPCListenerDelegate, UpdateProtocol {
    let config: Configuration
    private let lock = NSLock()
    private var used = false
    init(_ config: Configuration) { self.config = config; super.init() }

    func listener(_ listener: NSXPCListener, shouldAcceptNewConnection connection: NSXPCConnection) -> Bool {
        connection.setCodeSigningRequirement(config.peer)
        connection.exportedInterface = NSXPCInterface(with: UpdateProtocol.self)
        connection.exportedObject = self
        connection.resume()
        return true
    }

    func install(_ input: FileHandle, manifest: Data, signature: Data, reply: @escaping (Bool) -> Void) {
        lock.lock()
        defer { lock.unlock() }
        guard !used else { reply(false); return }
        used = true
        do {
            try apply(input, manifest, signature, config)
            reply(true)
        } catch { reply(false) }
    }
}

func request(_ config: Configuration, _ args: [String]) throws {
    guard geteuid() != 0, args.count == 5, Bundle.main.bundlePath == app,
          let manifest = Data(base64Encoded: args[2]), let signature = Data(base64Encoded: args[3]) else { throw Failure.invalid }
    let input = try FileHandle(forReadingFrom: URL(fileURLWithPath: args[1]))
    defer { try? input.close() }
    let service = SMAppService.daemon(plistName: label + ".plist")
    func observe(_ result: String) {
        guard config.mode == "test", ProcessInfo.processInfo.environment["MIRAI_UPDATE_TEST_ORIGIN"] != nil else { return }
        let file = URL(fileURLWithPath: args[1]).deletingLastPathComponent().appendingPathComponent("smoke-authorization.json")
        let record = ["mechanism": "SMAppService", "result": result]
        if let bytes = try? JSONSerialization.data(withJSONObject: record) {
            try? bytes.write(to: file, options: .withoutOverwriting)
        }
    }
    defer { try? service.unregister() }
    if service.status == .notRegistered {
        do { try service.register() }
        catch { if service.status != .requiresApproval { throw error } }
    }
    if service.status == .requiresApproval {
        let pt = args[4] == "pt-BR"
        _ = NSApplication.shared
        let alert = NSAlert()
        alert.messageText = pt ? "Autorize o Mirai nos Itens de Início" : "Allow Mirai in Login Items"
        alert.informativeText = pt ? "Após autorizar a atualização nos Ajustes do Sistema, clique em Continuar." :
            "After allowing the update in System Settings, click Continue."
        alert.addButton(withTitle: pt ? "Continuar" : "Continue")
        alert.addButton(withTitle: pt ? "Cancelar" : "Cancel")
        SMAppService.openSystemSettingsLoginItems()
        guard alert.accessoryView == nil else { throw Failure.invalid }
        guard alert.runModal() == .alertFirstButtonReturn else {
            observe("denied")
            throw Failure.denied
        }
    }
    guard service.status == .enabled else {
        observe("denied")
        throw Failure.denied
    }
    let connection = NSXPCConnection(machServiceName: label, options: .privileged)
    connection.setCodeSigningRequirement(config.peer)
    connection.remoteObjectInterface = NSXPCInterface(with: UpdateProtocol.self)
    connection.resume()
    defer { connection.invalidate() }
    guard let remote = connection.synchronousRemoteObjectProxyWithErrorHandler({ _ in }) as? UpdateProtocol else {
        throw Failure.invalid
    }
    var success = false
    remote.install(input, manifest: manifest, signature: signature) { success = $0 }
    guard success else { throw Failure.invalid }
    observe("success")
}

do {
    let config = try configuration()
    if geteuid() == 0 && CommandLine.arguments.dropFirst().elementsEqual(["--daemon"]) {
        let listener = NSXPCListener(machServiceName: label)
        let server = Daemon(config)
        listener.delegate = server
        listener.resume()
        withExtendedLifetime((listener, server)) { dispatchMain() }
    } else {
        try request(config, CommandLine.arguments)
    }
} catch Failure.denied { exit(126) }
catch { exit(1) }
