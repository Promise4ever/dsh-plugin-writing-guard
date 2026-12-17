import fs from 'node:fs'
import {apply} from '../lib/index.js'
const out='plugins/writing-guard/'
const schemas={}
apply({tools:{register:t=>schemas[t.name]=t.parameters},get(){},logger:{warn(){}}},{autoAuditOnWrite:false,stateFile:out+'unused'})
if(Object.keys(schemas).length!==13)throw Error('Unexpected tool count')
fs.cpSync('lib',out+'lib',{recursive:true,filter:p=>!p.includes('__pycache__')&& !p.endsWith('.pyc')})
fs.mkdirSync(out+'skills/writing-guard',{recursive:true})
const adapt=(file,...pairs)=>{
 let text=fs.readFileSync(file,'utf8')
 for(const [a,b] of pairs){if(!text.includes(a))throw Error('Missing '+a);text=text.replace(a,()=>b)}
 if(file==='lib/index.js')text=text.split('    return; // Codex loads')[0].trimEnd()+'\n}\n'
 fs.writeFileSync(out+file,text)
}
fs.writeFileSync(out+'lib/schemas.js','export default '+JSON.stringify(schemas,null,2)+'\n')
adapt('lib/index.js',["import { defineTool } from '@deepseek-ai/dsh-tools';",`import schemas from './schemas.js';\nconst defineTool = t => ({...t, parameters: schemas[t.name]});`],["import { createUserMessage } from '@deepseek-ai/dsh-llm';",'// No DSH lifecycle hooks in Codex.'],['// ---------- skill 自注册','return; // Codex loads the skill from its manifest.\n    // ---------- skill 自注册'])
adapt('lib/rules.js',[String.raw`['figure', /\bFigures?\s*\d+[a-z]?\b/gi],`,String.raw`['figure', /\b(?:Figures?|Figs?\.)\s*\d+[a-z]?\b/gi],
    ['number', /(?<![\w.])\d+\s+(?:participants?|patients?|subjects?|volunteers?)\b/gi],`])
adapt('skills/writing-guard/SKILL.md',['.docx 文件的自动审计已集成到插件的 `autoAuditOnWrite` 机制中','Codex 下使用 writing-guard MCP，文件和目录均传绝对路径。无写后钩子，改稿后调用 writing_audit 并提供 original；Word 编辑后调用 writing_word_audit 和 writing_word_package_validate。仅在用户要求修改时写入。'])
