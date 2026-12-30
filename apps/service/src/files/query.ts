import { ApplicationError,appError } from "@mirai/contracts"
import { lstat } from 'node:fs/promises'
import { DuckDBInstance } from '@duckdb/node-api'
import type { Command } from '@mirai/contracts'
import type { Store } from '../storage/database'
import { holdFile } from './use'
import { areaOf, resolveInside } from './files'
import { randomUUID } from 'node:crypto'

const readers:Record<string,(path:string)=>string>={
  csv:path=>`read_csv_auto(${path})`,
  tsv:path=>`read_csv_auto(${path}, delim='\\t')`,
  parquet:path=>`read_parquet(${path})`,
  json:path=>`read_json_auto(${path})`,
  jsonl:path=>`read_json_auto(${path}, format='newline_delimited')`,
  ndjson:path=>`read_json_auto(${path}, format='newline_delimited')`,
}
const ROW_LIMIT=10000
const TIME_LIMIT=120_000
const quote=(text:string)=>`'${text.replaceAll("'","''")}'`

/**
 * SQL over one data file with DuckDB, the file being the view `data`. Each query gets its own in-memory database
 * that, once the view exists, reads no other file: the SQL cannot reach the rest of the disk.
 */
export async function queryData(store:Store, req:Command) {
  const {path,sql}=req.payload
  if(typeof sql!=='string')throw appError('invalidQuery')
  if(sql.length>100_000)throw appError('queryTooLong')
  // DuckDB reports a generic native callback failure for comments without statements.
  if(/^(?:[\s;]|--[^\r\n]*(?:\r?\n|$)|\/\*(?:[^*]|\*(?!\/))*\*\/)*$/.test(sql))throw appError('emptyQuery')
  const limit=Math.min(ROW_LIMIT,Math.max(1,Number(req.payload.limit) || 1000))
  const extension=typeof path==='string' ? path.toLowerCase().split('.').at(-1) ?? '' : ''
  const reader=Object.hasOwn(readers,extension)?readers[extension]:undefined
  if(!reader) throw appError('unsupportedQueryFormatUseCsvTsvParquetJson')
  let stage:'file'|'engine'|'data'|'sql'='file'
  let timedOut=false
  const editorId=randomUUID(), lease={...req,payload:{editorId,path}}
  if(req.target.worktreeId) holdFile(store,{...lease,action:'files.hold'},req)
  try {
    const {full}=await resolveInside(await areaOf(store,req.target),path)
    const original=await lstat(full)
    if(!original.isFile()) throw appError('selectARegularFile')
    stage='engine'
    const instance=await DuckDBInstance.create(':memory:')
    const connection=await instance.connect().catch(error=>{instance.closeSync();throw error})
    const timer=setTimeout(()=>{timedOut=true;connection.interrupt()},TIME_LIMIT)
    try {
      stage='data'
      await connection.run(`CREATE VIEW data AS SELECT * FROM ${reader(quote(full))}`)
      stage='engine'
      await connection.run(`SET allowed_paths=[${quote(full)}]`)
      await connection.run('SET enable_external_access=false')
      await connection.run('SET lock_configuration=true')
      const schema=req.payload.schema===true
        ? (await connection.runAndReadAll('DESCRIBE data')).getRowObjectsJson().map(row=>({name:String(row.column_name),type:String(row.column_type)}))
        : undefined
      stage='sql'
      const started=performance.now()
      const statements=await connection.extractStatements(sql)
      if(!statements.count) throw appError('emptyQuery')
      for(let index=0;index<statements.count-1;index++) await (await statements.prepare(index)).run()
      const result=await (await statements.prepare(statements.count-1)).streamAndReadUntil(limit+1)
      try{
        const rows=result.getRowsJson()
        const latest=await lstat(full)
        if(latest.dev!==original.dev||latest.ino!==original.ino||latest.ctimeMs!==original.ctimeMs||latest.size!==original.size)
          throw appError('treeItemChanged')
        return {
          columns:result.columnNames().map((name,index)=>({name,type:result.columnType(index).toString()})),
          rows:rows.slice(0,limit),more:!result.done||rows.length>limit,elapsed:Math.round(performance.now()-started),...(schema?{schema}:{}),
        }
      }finally{result.closeSync()}
    } finally {
      clearTimeout(timer)
      try{connection.closeSync()}finally{instance.closeSync()}
    }
  }catch(error){
    // DuckDB diagnostics can contain SQL, sample rows and absolute paths.
    if(error instanceof ApplicationError)throw error
    if(timedOut)throw appError('queryTimedOut')
    const code=(error as NodeJS.ErrnoException)?.code
    if(code==='ENOENT'||code==='ENOTDIR')throw appError('fileReadMissing')
    if(code==='EPERM'||code==='EACCES')throw appError('fileReadDenied')
    const message=error instanceof Error?error.message:''
    if(/permission error|external access|access denied|configuration is locked/i.test(message))
      throw appError(stage==='data'?'fileReadDenied':'queryAccessDenied')
    if(stage==='file')throw appError('fileReadFailed')
    if(stage==='data'||/^(?:Invalid Input|IO) Error:.*(?:CSV|JSON|Parquet)/im.test(message)){
      if(extension==='parquet'&&/magic bytes|too small|not a parquet|invalid parquet/i.test(message))throw appError('queryParquetInvalid')
      throw appError('queryDataInvalid')
    }
    if(stage==='sql'&&/^(?:Failed to extract statements: )?(?:Parser|Binder|Catalog|Conversion|Out of Range|Invalid Input|Syntax) Error:/i.test(message)){
      const line=Number(/^LINE (\d+):/m.exec(message)?.[1])
      throw appError('querySyntax',...Number.isSafeInteger(line)&&line>0&&line<=sql.split('\n').length?[line]:[])
    }
    throw appError('queryEngineFailed')
  } finally {
    if(req.target.worktreeId) holdFile(store,{...lease,action:'files.release'},req)
  }
}
