import {useEffect,useState} from 'react'

export function useRetryDeadline(deadline?:number){
  const [,wake]=useState(0)
  useEffect(()=>{
    if(!deadline)return
    let timer:ReturnType<typeof setTimeout>
    function schedule(){
      const remaining=Number(deadline)-Date.now()
      if(remaining<=0)wake(value=>value+1)
      else timer=setTimeout(schedule,Math.min(remaining,2_147_483_647))
    }
    schedule()
    return ()=>clearTimeout(timer)
  },[deadline])
  return !!deadline&&deadline>Date.now()
}
