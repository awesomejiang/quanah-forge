importScripts('solver.js')

function targetPlan({budget,goal,event,current}) {
  const money=Math.floor(budget/10)
  const start=id(current)
  const moves=model(event)
  const states=moves.flatMap((move,n)=>move.total<=20?[n]:[])
  const reached=levelsById.map(([main])=>main>=goal)
  const count=moves.length
  const history=Array.from({length:6},()=>({
    success:new Float64Array(count), failure:new Float64Array(count), action:new Uint8Array(count)
  }))
  const wins=(p,f,bestP,bestF)=>p>.5 && bestP>.5 ? f<bestF : p>bestP
  let comparison

  for (let b=0;b<=money;b++) {
    const row=history[b%history.length]
    for (const n of states) {
      const move=moves[n]
      let success=Number(reached[n])
      let failure=1-success
      let action=0
      let enhance=null
      let reset=null
      if (!reached[n] && b>=move.cost && move.outcomes.length) {
        const previous=history[(b-move.cost)%history.length]
        let p=0
        let f=0
        for (const {probability,next} of move.outcomes) {
          p+=probability*previous.success[next]
          f+=probability*previous.failure[next]
        }
        p=Math.min(1,p)
        f=Math.min(1,f)
        if (wins(p,f,success,failure)) {
          success=p
          failure=f
          action=1
        }
        if (b===money && n===start) enhance=p
      }
      // A reset consumes no fragments. State zero has already been calculated for this row.
      if (!reached[n] && move.total>=10) {
        const p=row.success[0]
        const f=row.failure[0]
        if (wins(p,f,success,failure)) {
          success=p
          failure=f
          action=2
        }
        if (b===money && n===start) reset=p
      }
      row.success[n]=success
      row.failure[n]=failure
      row.action[n]=action
      if (b===money && n===start) comparison={enhance,reset}
    }
  }

  const final=history[money%history.length]
  const action=final.action[start]
  const move=moves[start]
  const after=action===1 ? history[(money-move.cost)%history.length] : null
  return {
    probability:final.success[start], failure:final.failure[start], reached:reached[start],
    action, comparison, cost:action===1?move.cost*10:0,
    outcomes:after ? move.outcomes.map(({line,probability,next})=>({
      line, probability, current:levelsById[next], nextAction:after.action[next],
      reached:reached[next]
    })) : []
  }
}

self.onmessage=({data})=>{
  try { self.postMessage(targetPlan(data)) }
  catch (error) { self.postMessage({error:error.message}) }
}
