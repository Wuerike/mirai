export function MiraiMark({size}: {size: number}) {
  return <span aria-hidden="true" className="mirai-mark"
    style={{width: size, height: size, maskImage: 'url("./mirai.svg")'}}/>
}
