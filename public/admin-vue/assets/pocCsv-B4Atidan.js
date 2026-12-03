import{n as u}from"./migrationListPoc-CmpH2z6E.js";function g(a,c,o){const n=URL.createObjectURL(new Blob([c],{type:o})),r=document.createElement("a");r.href=n,r.download=a,r.click(),setTimeout(()=>URL.revokeObjectURL(n),1e3)}function E(a){return"\uFEFF"+a.map(c=>'"'+c.replace(/"/g,'""')+'"').join(",")+`\r
`}function F(a,c){const o=[],n=[],r=a.replace(/^\uFEFF/,"").replace(/\r\n?/g,`
`);let l="",i=!1,f=!1;for(let e=0;e<=r.length;e++){const t=r[e]??`
`;if(i)t==='"'&&r[e+1]==='"'?(l+='"',e++):t==='"'?(i=!1,f=!0):l+=t;else if(t===","||t===`
`)n.push(l.trim()),l="",f=!1,t===`
`&&(n.some(Boolean)&&o.push([...n]),n.length=0);else if(t==='"'&&!l&&!f)i=!0;else{if(f||t==='"')throw new Error("CSV 引号格式有误，请使用模板重新保存文件。");l+=t}}if(i)throw new Error("CSV 中存在未闭合的引号。");const s=(o.shift()??[]).map(u),h=new Map(c.map(e=>[u(e),e]));if(!s.length||new Set(s).size!==s.length||s.some(e=>!h.has(e)))throw new Error("CSV 列名有误，请使用下载的模板。");if(!o.length)throw new Error("文件没有可导入的记录。");return o.map((e,t)=>{if(e.length!==s.length)throw new Error(`第 ${t+2} 行的列数与表头不一致。`);return Object.fromEntries(s.map((m,p)=>[h.get(m),e[p]??""]))})}export{g as d,E as p,F as r};
