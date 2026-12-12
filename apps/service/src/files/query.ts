import { appError } from "@mirai/contracts"
import { stat } from 'node:fs/promises'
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
  if(typeof sql!=='string' || !sql.trim() || sql.length>100_000) throw appError('invalidQuery')
  const limit=Math.min(ROW_LIMIT,Math.max(1,Number(req.payload.limit) || 1000))
  const extension=typeof path==='string' ? path.toLowerCase().split('.').at(-1) ?? '' : ''
  const reader=readers[extension]
  if(!reader) throw appError('unsupportedQueryFormatUseCsvTsvParquetJson')
  const editorId=randomUUID(), lease={...req,payload:{editorId,path}}
  if(req.target.worktreeId) holdFile(store,{...lease,action:'files.hold'},req)
  try {
    const {full}=await resolveInside(await areaOf(store,req.target),path)
    if(!(await stat(full)).isFile()) throw appError('selectARegularFile')
    const instance=await DuckDBInstance.create(':memory:')
    const connection=await instance.connect()
    const timer=setTimeout(()=>connection.interrupt(),TIME_LIMIT)
    try {
      await connection.run(`CREATE VIEW data AS SELECT * FROM ${reader(quote(full))}`)
      await connection.run(`SET allowed_paths=[${quote(full)}]`)
      await connection.run('SET enable_external_access=false')
      await connection.run('SET lock_configuration=true')
      const schema=req.payload.schema===true
        ? (await connection.runAndReadAll('DESCRIBE data')).getRowObjectsJson().map(row=>({name:String(row.column_name),type:String(row.column_type)}))
        : undefined
      const started=performance.now()
      const statements=await connection.extractStatements(sql)
      if(!statements.count) throw appError('emptyQuery')
      for(let index=0;index<statements.count-1;index++) await (await statements.prepare(index)).run()
      const result=await (await statements.prepare(statements.count-1)).streamAndReadUntil(limit+1)
      const rows=result.getRowsJson()
      const more=!result.done || rows.length>limit
      result.closeSync()
      return {
        columns:result.columnNames().map((name,index)=>({name,type:result.columnType(index).toString()})),
        rows:rows.slice(0,limit),more,elapsed:Math.round(performance.now()-started),...(schema ? {schema} : {}),
      }
    } finally {
      clearTimeout(timer)
      connection.closeSync()
      instance.closeSync()
    }
  } finally {
    if(req.target.worktreeId) holdFile(store,{...lease,action:'files.release'},req)
  }
}
