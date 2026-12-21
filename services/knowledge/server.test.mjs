import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

test('project knowledge workflow over HTTP with SQLite and simulated providers', async t => {
  Object.assign(process.env, {
    ORG_ID:'demo', JIRA_PROJECT:'CGAI', JIRA_SITE:'https://tracker.example',
    JIRA_EMAIL:'service@example.test', JIRA_TOKEN:'fixture', SERVICE_TOKEN:'local-test',
    AI_BASE:'https://ai.example', AI_TOKEN:'fixture', VALIDATION_URL:'https://validator.example/check',
    VALIDATION_TOKEN:'fixture', INDEX_DB:':memory:', PORT:'0', HOST:'127.0.0.1',
    TEST_STEPS_FIELD:'customfield_10001', TEST_SUBTASK_TYPE:'Test subtask'
  });
  const httpFetch = globalThis.fetch;
  const calls = { summaries:0, embeddings:0, validations:0, writes:[] };
  const issue = {summary:'Payment retry',description:'Retry once',issuetype:{name:'Epic'},
    status:{name:'Open'},project:{key:'CGAI'},subtasks:[],issuelinks:[]};
  const children=[];
  const comments=[{id:'42',body:'Root cause: limit one. Fix: restore three.'}];
  t.mock.method(globalThis,'fetch',async (url,options) => {
    const u=new URL(url), body=options.body && JSON.parse(options.body);
    const reply=value=>new Response(JSON.stringify(value));
    if(u.host==='validator.example'){calls.validations++;return reply({passed:true});}
    if(u.pathname==='/embeddings'){calls.embeddings++;return reply({data:[{embedding:[1,0]}]});}
    if(u.pathname==='/chat/completions'){
      const prompt=body.messages[0].content;
      let result={summary:'Project summary'};
      if(prompt.includes('acceptanceSummary')){calls.summaries++;result={summary:'Retry',acceptanceSummary:'Three attempts',terms:['retry']};}
      if(prompt.includes('this comment')) throw Error('Refined RCA was summarized again');
      if(prompt.includes('stories:')) result={stories:[{title:'Retry checkout',description:'Given a timeout, retry.'}]};
      return reply({choices:[{message:{content:JSON.stringify(result)}}]});
    }
    if(u.pathname.endsWith('/comment'))return reply({total:comments.length,comments});
    if(u.pathname.endsWith('/search/jql'))return reply({issues:body.jql.includes('parent =')?children:[{key:'CGAI-1'}]});
    if(u.pathname.endsWith('/issue/CGAI-1'))return reply({key:'CGAI-1',fields:issue});
    if(u.pathname.endsWith('/issue') && options.method==='POST'){
      calls.writes.push(body.fields);
      const key='CGAI-'+(10+calls.writes.length);
      if(body.fields.issuetype.name==='Story')children.push({key,fields:{summary:body.fields.summary}});
      return reply({key});
    }
    throw Error('Unexpected upstream request '+u.pathname);
  });
  const {server}=await import('./server.mjs');
  if(!server.listening)await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const post=async(op,body={})=>(await httpFetch('http://127.0.0.1:'+server.address().port+'/'+op,{
    method:'POST',headers:{Authorization:'Bearer local-test'},body:JSON.stringify(body)
  })).json();
  assert.equal((await post('sync')).ok,true);
  assert.equal((await post('event',{webhookEvent:'comment_created',issueKey:'CGAI-1'})).changed,false);
  assert.match((await post('discussion',{issueKey:'CGAI-1'})).discussion,/restore three/);
  issue.status.name='Done';
  await post('event',{webhookEvent:'jira:issue_updated',issueKey:'CGAI-1',changelog:{items:[{field:'status'}]}});
  assert.equal(calls.embeddings,1);
  assert.equal(calls.summaries,1);
  issue.description='Retry three times.';
  const event={webhookEvent:'jira:issue_updated',issueKey:'CGAI-1'};
  assert.deepEqual((await post('event',event)).validation,{passed:true});
  await post('event',event);
  assert.equal(calls.validations,1);
  assert.equal((await post('search',{query:'retry'})).results[0].status,'Done');
  assert.equal((await post('project',{project:'OTHER'})).ok,false);
  assert.equal((await post('epics',{title:'Checkout',feature:'Reliable payment',reporter:'alice'})).ok,true);
  assert.equal(calls.writes[0].description.type,'doc');
  assert.equal((await post('stories',{epicKey:'CGAI-1'})).created.length,1);
  assert.equal((await post('stories',{epicKey:'CGAI-1'})).skipped.length,1);
  const steps=[{action:'Pay',expected:'Receipt'}];
  assert.equal((await post('tests',{parentKey:'CGAI-1',title:'Retry',steps})).ok,true);
  assert.deepEqual(calls.writes.at(-1).customfield_10001,steps);
  assert.equal(calls.writes.at(-1).description.content[0].type,'orderedList');
  await post('event',{webhookEvent:'jira:issue_deleted',issueKey:'CGAI-1'});
  assert.deepEqual((await post('search',{query:'retry'})).results,[]);
});
