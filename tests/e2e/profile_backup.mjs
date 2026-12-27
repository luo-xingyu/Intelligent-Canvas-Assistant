import assert from "node:assert/strict";
import {conversationChanges, portable, validateConversations} from "../../frontend/src/features/portable.ts";
const prefix = "canvas.chat.v1.demo.";
const current = JSON.stringify({rows:[{mine:true,text:"本机"}],context:["f1"]});
const remote = JSON.stringify({rows:[{mine:false,text:"备份"}],context:[]});
const backup = {title:"复习", current:remote, sessions:[]};
const storage = new Map([[prefix.slice(0,-1),current],[prefix+"sessions","[]"]]);
const view = {getItem:key=>storage.get(key)??null};
assert(validateConversations(backup));
assert(!validateConversations({...backup,current:'{"rows":[{}]}'}));
assert(portable("preferences",{minutes:15,notify:false}));
assert(!portable("preferences",{minutes:-1,notify:true}));
assert(!portable("sessions",[]));
assert(!portable("activeTitle","机密"));
assert.deepEqual(conversationChanges(prefix,backup,"保留本机",view),[]);
for (let i=0;i<2;i++)
  for (const [key,,value] of conversationChanges(prefix,backup,"合并",view))
    storage.set(key,value);
assert.equal(storage.get(prefix.slice(0,-1)),current);
assert.deepEqual(JSON.parse(storage.get(prefix+"sessions")).map(row=>row.raw),[remote]);
const changes=conversationChanges(prefix,backup,"使用备份",view);
for (const [key,,value] of changes) storage.set(key,value);
assert.equal(storage.get(prefix.slice(0,-1)),remote);
for (const [key,old] of changes.reverse()) old===null?storage.delete(key):storage.set(key,old);
assert.equal(storage.get(prefix.slice(0,-1)),current);

assert(!portable("lecture.history", [null]));
assert(!portable("f1.highlights", [{id:1,page:1,text:"",note:"",rects:[null]}]));
assert(portable("lecture.history", [{id:"1",name:"第一课",time:12,duration:90}]));
