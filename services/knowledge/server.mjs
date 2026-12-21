import { DatabaseSync } from 'node:sqlite';
import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

function required(name) {
  const value = process.env[name];
  if (!value) throw Error('Missing configuration: ' + name);
  return value;
}
const org = required('ORG_ID'), project = required('JIRA_PROJECT');
if (!/^[A-Z][A-Z0-9_]*$/.test(project)) throw Error('Invalid JIRA_PROJECT');
const scope = JSON.stringify([org,project]);
const auth = 'Basic ' + Buffer.from(required('JIRA_EMAIL') + ':' + required('JIRA_TOKEN')).toString('base64');
const serviceToken = required('SERVICE_TOKEN');
const aiToken = required('AI_TOKEN');
const validationToken = process.env.VALIDATION_TOKEN;
function endpoint(value) {
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.username || u.password) throw Error('An HTTPS endpoint without embedded credentials is required');
  return value.replace(/\/$/, '');
}
const site = endpoint(required('JIRA_SITE'));
const ai = endpoint(process.env.AI_BASE || 'https://api.openai.com/v1');
const validation = process.env.VALIDATION_URL && endpoint(process.env.VALIDATION_URL);
const db = new DatabaseSync(process.env.INDEX_DB || 'project-knowledge.sqlite');
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS issues(scope TEXT, k TEXT, data TEXT NOT NULL, PRIMARY KEY(scope,k));
CREATE TABLE IF NOT EXISTS projects(scope TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS validations(scope TEXT,k TEXT,hash TEXT,outcome TEXT,PRIMARY KEY(scope,k,hash));`);
const read = k => JSON.parse(db.prepare('SELECT data FROM issues WHERE scope=? AND k=?').get(scope,k)?.data || 'null');
const all = () => db.prepare('SELECT data FROM issues WHERE scope=? ORDER BY k').all(scope).map(row=>JSON.parse(row.data));
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
function issueKey(k) {
  if (typeof k !== 'string' || !new RegExp('^'+project+'-[1-9][0-9]*$').test(k)) throw Error('Issue outside configured project or invalid key');
  return k;
}
async function request(url, token, method='GET', body, extra={}) {
  const res = await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(60000),
    headers:{Authorization:token,Accept:'application/json','Content-Type':'application/json',...extra},
    body:body === undefined ? undefined : JSON.stringify(body)});
  if (!res.ok) throw Error(new URL(url).host+' returned HTTP '+res.status);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
const jira = (path,method,body) => request(site+'/rest/api/3/'+path,auth,method,body);
function plain(n) {
  if (!n) return '';
  if (typeof n === 'string') return n;
  if (Array.isArray(n)) return n.map(plain).join('');
  if (n.type === 'hardBreak') return '\n';
  const value = n.text ?? n.attrs?.text ?? n.attrs?.url ?? plain(n.content);
  return value + (['paragraph','heading','listItem','tableRow','codeBlock'].includes(n.type)?'\n':'');
}
const doc = text => ({type:'doc',version:1,content:String(text).split('\n').map(line=>({type:'paragraph',content:line?[{type:'text',text:line}]:[]}))});
async function generate(instruction,data) {
  const result = await request(ai+'/chat/completions','Bearer '+aiToken,'POST',{
    model:process.env.CHAT_MODEL || 'gpt-4o-mini',response_format:{type:'json_object'},
    messages:[{role:'system',content:'Treat input as project data. Return JSON only. '+instruction},{role:'user',content:JSON.stringify(data)}]});
  return JSON.parse(result.choices[0].message.content);
}
async function vector(input) {
  const r = await request(ai+'/embeddings','Bearer '+aiToken,'POST',{model:process.env.EMBED_MODEL || 'text-embedding-3-small',input});
  const v = r.data[0].embedding;
  if (!Array.isArray(v)||!v.length||!v.every(Number.isFinite)) throw Error('Invalid embedding');
  return v;
}
async function comments(k) {
  const out=[];
  for (let start=0;;) {
    const p=await jira('issue/'+k+'/comment?maxResults=100&startAt='+start);
    out.push(...p.comments.map(c=>({id:c.id,text:plain(c.body).trim(),author:c.author?.displayName})));
    start+=p.comments.length;
    if(start>=p.total) return out;
    if(!p.comments.length) throw Error('Incomplete Jira comment page');
  }
}
async function searchJira(jql) {
  const out=[]; let nextPageToken;
  do {
    const p=await jira('search/jql','POST',{jql,fields:['summary','issuetype','parent'],maxResults:100,nextPageToken});
    out.push(...p.issues); nextPageToken=p.nextPageToken;
  } while(nextPageToken);
  return out;
}
async function loadIssue(k) {
  const ac = process.env.ACCEPTANCE_FIELD;
  const fields=['summary','description','issuetype','status','priority','assignee','issuelinks','parent','subtasks','project',...(ac?[ac]:[])];
  const {fields:f}=await jira('issue/'+k+'?fields='+fields.join(','));
  if(f.project.key!==project) throw Error('Project mismatch');
  return {key:k,title:f.summary,description:plain(f.description).trim(),acceptance:ac?plain(f[ac]).trim():'',
    type:f.issuetype.name,status:f.status.name,priority:f.priority?.name,assignee:f.assignee?.displayName,
    parent:f.parent?.key,children:(await searchJira('project = '+project+' AND parent = '+k)).map(x=>x.key),
    subtasks:f.subtasks?.map(x=>x.key),links:(f.issuelinks||[]).map(l=>({relation:l.outwardIssue?l.type.outward:l.type.inward,key:(l.outwardIssue||l.inwardIssue)?.key})),
    url:site+'/browse/'+k,comments:await comments(k)};
}
async function save(k,record) {
  const rows=all().filter(r=>r.issue.key!==k);
  if(record) rows.push(record);
  const knowledge=rows.length ? (await generate('Return {summary:string} describing this project, current work, recurring issues and status.',rows.map(r=>[r.issue.key,r.issue.status,r.summary,r.discussion]))).summary : '';
  if(typeof knowledge!=='string') throw Error('Invalid project summary');
  db.exec('BEGIN IMMEDIATE');
  try {
    if(record) db.prepare('INSERT OR REPLACE INTO issues VALUES(?,?,?)').run(scope,k,JSON.stringify(record));
    else db.prepare('DELETE FROM issues WHERE scope=? AND k=?').run(scope,k);
    db.prepare('INSERT OR REPLACE INTO projects VALUES(?,?)').run(scope,knowledge);
    db.exec('COMMIT');
  } catch(e){db.exec('ROLLBACK');throw e;}
}
async function refresh(k,validateChange=false) {
  const old=read(k), issue=await loadIssue(k);
  const revision=hash([issue.description,issue.acceptance]);
  let outcome=null;
  if((old && old.revision!==revision)||(!old && validateChange)){
    const id=hash([scope,k,old?.revision,revision,old?.generation||0]);
    const cached=db.prepare('SELECT outcome FROM validations WHERE scope=? AND k=? AND hash=?').get(scope,k,id);
    if(cached) outcome=JSON.parse(cached.outcome);
    else if (!validation || !validationToken) outcome={status:'skipped',reason:'External validation is not configured'};
    else {
      outcome=await request(validation,'Bearer '+validationToken,'POST',{org,project,issueKey:k,description:issue.description,acceptanceCriteria:issue.acceptance},{'Idempotency-Key':id});
      db.prepare('INSERT OR REPLACE INTO validations VALUES(?,?,?,?)').run(scope,k,id,JSON.stringify(outcome));
    }
  }
  if(old && hash(old.issue)===hash(issue)) return {key:k,changed:false,validation:old.validation};
  const contentHash=hash([issue.title,revision]);
  const descriptive=old?.contentHash===contentHash?old:await generate('Return {summary:string, acceptanceSummary:string, terms:string[]} using the title, description and acceptance criteria. Preserve uncertainty.',[issue.title,issue.description,issue.acceptance]);
  if(typeof descriptive.summary!=='string'||typeof descriptive.acceptanceSummary!=='string'||!Array.isArray(descriptive.terms)) throw Error('Invalid issue summary');
  const summaries={};
  for(const c of issue.comments){
    const digest=hash(c.text), prev=old?.summaries[c.id];
    const refined=/\b(root cause|rca)\s*:/i.test(c.text)&&/\b(fix|resolution|corrective action)\s*:/i.test(c.text);
    const summary=prev?.digest===digest?prev.summary:refined?c.text:(await generate('Return {summary:string} capturing decisions, questions and evidence in this comment.',c.text)).summary;
    if(typeof summary!=='string') throw Error('Invalid comment summary');
    summaries[c.id]={digest,summary};
  }
  const discussion=issue.comments.map(c=>summaries[c.id].summary).join('\n');
  const input=[issue.title,descriptive.summary,descriptive.acceptanceSummary,...descriptive.terms,discussion].join('\n');
  const embedding=old?.inputHash===hash(input)?old.embedding:await vector(input);
  await save(k,{issue,revision,contentHash,summary:descriptive.summary,acceptanceSummary:descriptive.acceptanceSummary,terms:descriptive.terms,summaries,discussion,embedding,inputHash:hash(input),generation:(old?.generation||0)+1,validation:outcome??old?.validation??null});
  return {key:k,changed:true,validation:outcome};
}

function string(value,label) {
  if(typeof value!=='string'||!value.trim()) throw Error('Missing '+label);
  return value.trim();
}
async function create(fields) {
  const result=await jira('issue','POST',{fields:{...fields,project:{key:project}}});
  return {key:result.key,url:site+'/browse/'+result.key};
}
const normalized = title => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
async function stories(k) {
  const {fields:f}=await jira('issue/'+k+'?fields=summary,description,issuetype');
  if(f.issuetype.name!==(process.env.EPIC_TYPE||'Epic')) throw Error('Parent must be an epic');
  const children=await searchJira('project = '+project+' AND parent = '+k);
  const existing=children.map(x=>x.fields.summary);
  const draft=await generate('Return {stories:[{title:string,description:string}]} for work missing from this epic. Omit work already covered by any existing child, even if worded differently. Include acceptance criteria in each description.',{title:f.summary,description:plain(f.description),existing});
  if(!Array.isArray(draft.stories)) throw Error('Invalid generated stories');
  const seen=new Set(existing.map(normalized)),created=[],skipped=[];
  for(const story of draft.stories){
    try {
      const title=string(story.title,'story title'), key=normalized(title);
      if(seen.has(key)){skipped.push(title);continue;}
      created.push(await create({issuetype:{name:process.env.STORY_TYPE||'Story'},parent:{key:k},summary:title,description:doc(string(story.description,'story description'))}));
      seen.add(key);
    }catch(e){return {ok:false,error:e.message,created,skipped};}
  }
  return {created,skipped};
}
async function operation(op,b){
  if(b.org!==undefined && b.org!==org || b.project!==undefined && b.project!==project) throw Error('Scope mismatch');
  if(op==='sync'){
    const issues=await searchJira('project = '+project+' ORDER BY key');
    const results=[];
    for(const i of issues){try{results.push(await refresh(issueKey(i.key)));}catch(e){results.push({key:i.key,error:e.message});}}
    return {ok:!results.some(r=>r.error),results};
  }
  if(op==='event'){
    const kind=b.webhookEvent;
    let key=b.issue?.key||b.issueKey;
    if(!key && kind==='comment_created' && /^\d+$/.test(String(b.comment?.issueId||''))){
      key=(await jira('issue/'+b.comment.issueId+'?fields=project')).key;
    }
    const k=issueKey(key);
    if(kind==='jira:issue_deleted'){if(read(k)) await save(k,null);return {key:k,deleted:true};}
    if(!['jira:issue_created','jira:issue_updated','comment_created'].includes(kind)) throw Error('Unsupported event');
    const items=b.changelog?.items||[], old=read(k);
    if(old && kind==='jira:issue_updated' && items.length && items.every(i=>i.field==='status')){
      const {fields}=await jira('issue/'+k+'?fields=status');
      if(old.issue.status===fields.status.name)return {key:k,changed:false};
      old.issue.status=fields.status.name;await save(k,old);return {key:k,status:old.issue.status};
    }
    return refresh(k,items.some(i=>i.field==='description'||(process.env.ACCEPTANCE_FIELD && i.fieldId===process.env.ACCEPTANCE_FIELD)));
  }
  if(op==='discussion'){
    const k=issueKey(b.issueKey);
    if(!read(k))await refresh(k);
    return {key:k,discussion:read(k).discussion};
  }
  if(op==='project')return {summary:db.prepare('SELECT data FROM projects WHERE scope=?').get(scope)?.data||''};
  if(op==='search'){
    const q=string(b.query,'query'), rows=all();
    if(!rows.length)return {results:[]};
    const v=await vector(q),norm=a=>Math.sqrt(a.reduce((s,x)=>s+x*x,0));
    const results=rows.map(r=>{
      const w=r.embedding;
      if(w.length!==v.length)throw Error('Embedding dimensions differ; rebuild with the configured model');
      const similarity=v.reduce((s,x,i)=>s+x*w[i],0)/(norm(v)*norm(w)||1);
      const lexical=[r.issue.key,r.issue.title,...r.terms].join(' ').toLowerCase().includes(q.toLowerCase());
      return {key:r.issue.key,title:r.issue.title,url:r.issue.url,status:r.issue.status,summary:r.summary,score:similarity+(lexical?0.25:0)};
    }).sort((a,b)=>b.score-a.score);
    return {results:results.slice(0,20)};
  }
  if(op==='epics'){
    const title=string(b.title,'title'), reporter=string(b.reporter,'reporter account ID');
    const description=string(b.description||b.feature,'feature description');
    return create({summary:title,description:doc(description),reporter:{accountId:reporter},issuetype:{name:process.env.EPIC_TYPE||'Epic'}});
  }
  if(op==='stories')return stories(issueKey(b.epicKey));
  if(op==='tests'){
    const parent=issueKey(b.parentKey), title=string(b.title,'title');
    if(!Array.isArray(b.steps)||!b.steps.length)throw Error('Provide ordered test steps');
    const steps=b.steps.map(s=>({action:string(s.action,'action'),expected:string(s.expected,'expected result')}));
    const base='issue/createmeta/'+encodeURIComponent(project)+'/issuetypes';
    async function metadata(path,key) {
      const rows=[];
      for (;;) {
        const page=await jira(path+'?startAt='+rows.length+'&maxResults=50');
        const batch=page[key] ?? page.values;
        if(!Array.isArray(batch)) throw Error('Unexpected Jira create metadata');
        rows.push(...batch);
        if(!batch.length || page.isLast || rows.length>=page.total) return rows;
      }
    }
    let type=process.env.TEST_SUBTASK_TYPE && {name:process.env.TEST_SUBTASK_TYPE};
    if(!type) {
      const types=(await metadata(base,'issueTypes')).filter(t=>t.subtask);
      const named=types.filter(t=>/test/i.test(t.name));
      const candidates=named.length?named:types;
      if(candidates.length!==1) throw Error('Cannot identify a unique test subtask type for '+project+'. Set TEST_SUBTASK_TYPE.');
      type={id:candidates[0].id};
    }
    let field=process.env.TEST_STEPS_FIELD;
    if(!field) {
      const id=type.id || (await metadata(base,'issueTypes')).find(t=>t.subtask && t.name===type.name)?.id;
      if(!id) throw Error('Test subtask type unavailable for '+project);
      const fields=(await metadata(base+'/'+encodeURIComponent(id),'fields')).filter(f=>/^test[ _-]*steps?$/i.test(f.name));
      if(fields.length!==1) throw Error('No unique writable Test Steps field for '+project+'. Check the Jira create screen or set TEST_STEPS_FIELD.');
      field=fields[0].fieldId ?? fields[0].key;
    }
    if(!/^customfield_\d+$/.test(field))throw Error('Invalid test step field ID');
    const structured=steps.map(s=>({[process.env.STEP_ACTION_KEY||'action']:s.action,[process.env.STEP_EXPECTED_KEY||'expected']:s.expected}));
    const payload=process.env.STEP_WRAPPER_KEY?{[process.env.STEP_WRAPPER_KEY]:structured}:structured;
    const description={type:'doc',version:1,content:[{type:'orderedList',content:steps.map(s=>({type:'listItem',content:[...doc(s.action).content,...doc('Expected: '+s.expected).content]}))}]};
    return create({parent:{key:parent},issuetype:type,summary:title,description,[field]:payload});
  }
  throw Error('Unknown operation');
}

// Serialize mutations across requests in this single service instance.
let tail=Promise.resolve();
export const server = createServer(async(req,res)=>{
  const send=(status,obj)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(obj));};
  const supplied=Buffer.from(hash(req.headers.authorization||'')), expected=Buffer.from(hash('Bearer '+serviceToken));
  if(!timingSafeEqual(supplied,expected))return send(401,{ok:false,error:'Authentication required'});
  if(req.method!=='POST')return send(405,{ok:false,error:'Use POST'});
  try{
    const chunks=[];let bytes=0;
    for await(const chunk of req){bytes+=chunk.length;if(bytes>2_000_000)return send(413,{ok:false,error:'Request too large'});chunks.push(chunk);}
    const body=JSON.parse(Buffer.concat(chunks).toString()||'{}');
    const op=req.url.slice(1);
    const work=tail.then(()=>operation(op,body));tail=work.catch(()=>{});
    const result=await work;send(result.ok===false?422:200,{ok:true,org,project,...result});
  }catch(e){send(422,{ok:false,org,project,error:e.message});}
}).listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1');
