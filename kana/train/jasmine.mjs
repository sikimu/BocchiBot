import {getLlama,LlamaCompletion} from 'node-llama-cpp';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const path=process.env.JASMINE_MODEL||'jasmine.gguf';
const hash=createHash('sha256');
for await (const chunk of fs.createReadStream(path))hash.update(chunk);
if(hash.digest('hex')!=='623fcd09320243bc0ca6c736d266aa294105244db820c6171e20a7035b765f02')throw Error('Expected jasmine-yomi-4b Q8_0');
const llama=await getLlama({gpu:process.env.JASMINE_GPU==="auto"?"auto":false,build:"never"});
const model=await llama.loadModel({modelPath:path,gpuLayers:process.env.JASMINE_GPU==="auto"?"auto":0});
const jobs=JSON.parse(fs.readFileSync('raw/jobs.json','utf8'));
const result='raw/readings.jsonl';
const done=new Map(fs.existsSync(result)?fs.readFileSync(result,'utf8').split('\n').filter(Boolean).map(JSON.parse):[]);
const queue=[...new Set(Object.values(jobs).sort((a,b)=>a.join('').length-b.join('').length).flat())].filter(t=>/[^ぁ-ゖー。、]/u.test(t)&&!done.has(t));
const N=Number(process.env.PARALLEL||8);
const ctx=await model.createContext({contextSize:768,sequences:N,threads:7,batchSize:256});
let i=0;
console.log('pending',queue.length);
async function worker(){
 const seq=ctx.getSequence();
 const completion=new LlamaCompletion({contextSequence:seq});
 while(queue.length){
  const text=queue.shift();
  await seq.clearHistory();
  const input=model.tokenize(text+'<sep>',true);
  const kana=(await completion.generateCompletion(input,{temperature:0,maxTokens:384})).trim();
  fs.appendFileSync(result,JSON.stringify([text,kana])+'\n');
  if(++i%25===0)console.log(new Date().toISOString(),i,queue.length);
 }
}
await Promise.all(Array.from({length:N},worker));
await llama.dispose();
