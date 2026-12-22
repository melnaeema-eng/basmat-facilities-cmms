import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import React from 'react'
import {renderToString} from 'react-dom/server'
import {MemoryRouter,Routes,Route,Outlet} from 'react-router-dom'

test('locations route renders for a site viewer without granting edit access',async()=>{
 const server=await createServer({server:{middlewareMode:true},appType:'custom',plugins:[{
  name:'isolated-location-auth-fixture',enforce:'pre',
  load(id){
   if(id.endsWith('/src/context/AuthContext.jsx'))return "export const useAuth=()=>({can:(key,org)=>key==='sites.view'&&org==='a',access:{organizations:[{id:'a'}]},profile:{status:'active'}})"
   if(id.endsWith('/src/i18n/LanguageContext.jsx'))return "export const useLanguage=()=>({lang:'ar',t:key=>key});export const MessageText=()=>null"
  }
 }]})
 try{
  const {default:Page}=await server.ssrLoadModule('/src/pages/LocationManagement.jsx')
  const h=React.createElement
  const html=renderToString(h(MemoryRouter,{initialEntries:['/locations']},h(Routes,null,h(Route,{element:h(Outlet,{context:'a'})},h(Route,{path:'/locations',element:h(Page)})))))
  assert.match(html,/المواقع الرئيسية/)
  assert.match(html,/عرض فقط/)
  assert.match(html,/buildings/)
  assert.doesNotMatch(html,/>add</)
 }finally{await server.close()}
})
