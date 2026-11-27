import { afterEach, expect, it, vi } from 'vitest'
import { request, SESSION_CHANGED, upload } from '../api'
afterEach(() => vi.unstubAllGlobals())
it('keeps writes and uploads scoped to the last observed workspace and does not replay a stale write', async () => {
  const calls: {path:string;init:RequestInit}[]=[]
  const fetcher=vi.fn(async (path:string, init:RequestInit)=>{
    calls.push({path,init})
    if(path==='/api/session')return Response.json({workspace:{id:'east'}})
    if(path==='/api/media')return Response.json({id:'m',url:'local:m',name:'x',mime:'text/plain',size:1})
    return Response.json({error:'stale workspace'},{status:409})
  })
  vi.stubGlobal('fetch',fetcher)
  await request('session')
  const event=vi.fn()
  window.addEventListener(SESSION_CHANGED,event,{once:true})
  await expect(request('posts',{title:'A'})).rejects.toMatchObject({status:409})
  await upload(new File(['x'],'x.txt',{type:'text/plain'}))
  expect(calls).toHaveLength(3)
  expect(new Headers(calls[1].init.headers).get('X-Workspace-Id')).toBe('east')
  expect(new Headers(calls[2].init.headers).get('X-Workspace-Id')).toBe('east')
  expect(event).toHaveBeenCalledOnce()
})

