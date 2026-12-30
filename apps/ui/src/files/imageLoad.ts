import {classify} from '../tabs/tabRecovery'

// Each image attempt owns its URL until the source changes or the node leaves.
export function loadImagePreview(load:()=>Promise<{url:string}>,decode:(url:string)=>Promise<void>,
  display:(url:string)=>void,failed:(cause:string,decoding:boolean)=>void,revoke=(url:string)=>URL.revokeObjectURL(url)){
  let active=true,owned:string|undefined
  function release(){
    if(owned)revoke(owned)
    owned=undefined
  }
  async function run(){
    try{
      const {url}=await load()
      owned=url
      if(!active){release();return}
      await decode(url)
      if(active)display(url)
    }catch(error){
      const decoding=!!owned
      const cause=owned?'invalidResponse':classify(error)
      release()
      if(active)failed(cause,decoding)
    }
  }
  void run()
  return ()=>{active=false;release()}
}
