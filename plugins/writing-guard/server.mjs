import {apply} from './lib/index.js'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
const tools=new Map(), active=new Map()
apply({tools:{register:t=>tools.set(t.name,t)},get:()=>undefined,logger:{warn:console.error}},{autoAuditOnWrite:false,stateFile:fileURLToPath(new URL('./state.json',import.meta.url))})
const send=o=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...o})+'\n')
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
createInterface({input:process.stdin}).on('line',async line=>{
 let msg;try{msg=JSON.parse(line)}catch{return send({id:null,error:{code:-32700,message:'Parse error'}})}
 const {id,method,params:p={}}=msg??{}
 if(method==='notifications/cancelled')active.get(p.requestId)?.abort()
 if(id===undefined)return
 const ok=result=>send({id,result})
 if(method==='initialize')return ok({protocolVersion:versions.includes(p.protocolVersion)?p.protocolVersion:versions[0],capabilities:{tools:{}},serverInfo:{name:'writing-guard',version:'2.4.1'}})
 if(method==='ping')return ok({})
 if(method==='tools/list')return ok({tools:[...tools.values()].map(t=>({name:t.name,description:t.description,inputSchema:t.parameters,annotations:{readOnlyHint:!['writing_word_edit','writing_word_format_tables'].includes(t.name)}}))})
 if(method!=='tools/call')return send({id,error:{code:-32601,message:'Unknown method'}})
 const t=tools.get(p.name), a=p.arguments??{}, c=new AbortController();active.set(id,c)
 try{
 if(!t)throw Error('Unknown tool')
 for(const k of ['filePath','learnDir','fileBefore','fileAfter','outputPath'])if(a[k]&&!path.isAbsolute(a[k]))throw Error(k+' 请提供绝对路径')
 const value=await t.execute(a,{signal:c.signal,agent:{id:'codex',session:{header:{cwd:process.cwd()}}}})
 ok({content:[{type:'text',text:typeof value==='string'?value:JSON.stringify(value)}]})
 }catch(e){ok({isError:true,content:[{type:'text',text:String(e.message)}]})}finally{active.delete(id)}
})
