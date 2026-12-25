import {useEffect,useState} from 'react'

export function LoadingStatus({label,delay=200}:{label:string;delay?:number}){
  const [visible,setVisible]=useState(false)
  useEffect(()=>{
    const timer=setTimeout(()=>setVisible(true),delay)
    return ()=>clearTimeout(timer)
  },[delay])
  return visible?<div className="loading-status" role="status">
    <span className="action-spinner" aria-hidden="true"/><span className="sr-only">{label}</span>
  </div>:null
}
