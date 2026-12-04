const stats = {
  crit: ['暴击伤害', '百分点', .35],
  attack: ['攻击力 / 魔力', '点', 5],
  stat: ['角色主属性', '点', 100],
  boss: ['首领伤害', '百分点', 1],
  damage: ['伤害', '百分点', .75],
  ied: ['无视防御', '百分点', 1],
  xenon: ['尖兵全属性', '点', 48],
  hp: ['恶魔复仇者最大 HP', '点', 2100]
}
const primaryUnits = [0,1,2,3,4,6,8,10,13,16,20]
const costs = [1,1,1,2,2,2,2,3,4,5,5]
const chances = [.35,.35,.35,.20,.20,.20,.20,.15,.10,.05,0]
const rank = levels => levels[0]+levels[1]+levels[2]
const id = levels => levels[0]*121+levels[1]*11+levels[2]
const levelsById = Array.from({length:1331}, (_, n) => [Math.floor(n/121), Math.floor(n/11)%11, n%11])
function model(event) {
  return levelsById.map(levels => {
    const total = rank(levels)
    const main = levels[0]
    const p = chances[main] * (event && main >= 5 ? 1.2 : 1)
    const openSubs = Number(levels[1]<10) + Number(levels[2]<10)
    const side = openSubs ? (1-p)/openSubs : 0
    const probabilities = [p, levels[1]<10 ? side : 0, levels[2]<10 ? side : 0]
    return {
      total, cost: costs[main],
      outcomes: total >= 20 ? [] : probabilities.flatMap((probability, line) => probability ? [{
        probability, line, next: id(levels)+[121,11,1][line]
      }] : [])
    }
  })
}

const unitWeight = attribute => stats[attribute.type][2]*attribute.weight
function recommendAttributes(attributes, count=3) {
  return [...attributes.keys()].sort((a,b)=>unitWeight(attributes[b])-unitWeight(attributes[a]) || a-b).slice(0,count)
}
function solve({budget, event, attributes, cores}) {
  const steps = Math.floor(budget/10)
  const moves = model(event)
  const permutations = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]
  const weights = attributes.map(unitWeight)
  const recommended = recommendAttributes(attributes)
  const score = (levels, order) => primaryUnits[levels[0]]*weights[order[0]]+
    levels[1]*weights[order[1]]+levels[2]*weights[order[2]]
  const scores = cores.map(core => levelsById.map(levels => score(levels,core.order)))
  const actualByMain = (i,n,s) => scores[i][s]>scores[i][n]
    ? {value:scores[i][s],order:cores[i].order,restore:true}
    : {value:scores[i][n],order:cores[i].order}
  const byMain = cores.map(core => levelsById.map(levels => [0,1,2].map(main => {
    const options = permutations.slice(main*2,main*2+2).map(order=>order.map(j=>recommended[j]))
    const ordered = recommended[main]===core.order[0] && options[1][1]===core.order[1] ? options.reverse() : options
    const first = score(levels,ordered[0])
    const second = score(levels,ordered[1])
    return second>first ? {value:second,order:ordered[1]} : {value:first,order:ordered[0]}
  })))
  function placement(active,backups,details=false) {
    const existing = active.map((n,i)=>actualByMain(i,n,backups[i]))
    let best = {value:existing.reduce((sum,option)=>sum+option.value,0),options:existing,changes:0}
    for (const mains of permutations) {
      const options = mains.map((main,i)=>{
        const now = byMain[i][active[i]][main]
        const saved = byMain[i][backups[i]][main]
        return saved.value>now.value ? { ...saved, restore:true } : now
      })
      const value = options[0].value+options[1].value+options[2].value
      const changes = details ? options.filter((o,i)=>o.order.some((j,line)=>j!==cores[i].order[line])).length : 0
      if (!best || better(value,best) || (details && !better(best.value,{value}) && changes<best.changes)) {
        best = {value,options,changes}
      }
    }
    return best
  }
  const current = cores.map(core => id(core.current))
  const saved = cores.map(core => core.saved ? id(core.saved) : 0)
  const stop = {type:'stop'}
  const better = (value, best) => value > best.value + Math.max(Math.abs(value), Math.abs(best.value))*1e-12
  const arrangement = placement(current,[0,0,0],true)
  const arrangedStop = placement(current,saved,true)
  const cutoff = Symbol()
  const cache = new Map()

  function joint(b, active, backups) {
    const key = [b,...active,...backups].join(',')
    if (cache.has(key)) return cache.get(key)
    if (cache.size > 125000) throw cutoff
    let best = {value:placement(active,backups).value,action:stop}
    if (b) for (let i=0;i<3;i++) {
      const n = active[i], s = backups[i], move = moves[n]
      const next = [...active]
      if (move.outcomes.length && b >= move.cost) {
        let value = 0
        for (const outcome of move.outcomes) {
          next[i] = outcome.next
          value += outcome.probability * joint(b-move.cost,next,backups).value
        }
        if (better(value,best)) best = {value,action:{type:'enhance',i}}
      }
      if (move.total >= 10) {
        next[i] = 0
        const value = joint(b,next,backups).value
        if (better(value,best)) best = {value,action:{type:'reset',i}}
        if (move.total===20 && n!==s && (scores[i][n]>scores[i][s] || byMain[i][n].some((o,main)=>o.value>byMain[i][s][main].value))) {
          const newBackups = [...backups]
          newBackups[i] = n
          const valueWithSave = joint(b,next,newBackups).value
          if (better(valueWithSave,best)) best = {value:valueWithSave,action:{type:'save',i}}
        }
      }
    }
    cache.set(key,best)
    return best
  }

  // A feasible lower bound: optimize each core within a reserved budget.
  // When a new roll reaches 20, it may stop or restart against the existing backup.
  function perCore(i) {
    const fixedScores = levelsById.map(levels=>score(levels,arrangement.options[i].order))
    const fixedKeep = (n,s) => Math.max(fixedScores[n],fixedScores[s])
    const start = current[i]
    const oldBackup = saved[i]
    const protectStart = moves[start].total===20 && fixedScores[start]>fixedScores[oldBackup]
    const backup = protectStart ? start : oldBackup
    const initialNode = protectStart ? 0 : start
    const length = moves.length
    const plan = Array.from({length:6},()=>new Float64Array(length))
    const values = new Float64Array(steps+1)
    const actions = new Uint8Array(steps+1)
    const reachable = moves.flatMap((move,n)=>move.total<=20?[n]:[])
    const floor = moves.map((_,n)=>fixedKeep(n,backup))

    for (let b=0;b<=steps;b++) {
      const currentRow = plan[b%plan.length]
      for (const n of reachable) {
        const move = moves[n]
        let best = floor[n]
        let action = 0
        if (b>=move.cost && move.outcomes.length) {
          const previous = plan[(b-move.cost)%plan.length]
          let value = 0
          for (const outcome of move.outcomes) value += outcome.probability*previous[outcome.next]
          if (value>best+Math.max(Math.abs(best),Math.abs(value))*1e-12) {
            best=value
            action=1
          }
        }
        // Node zero is computed first. A reset uses its value at this same budget.
        if (b && move.total>=10 && currentRow[0]>best+Math.abs(currentRow[0])*1e-12) {
          best=currentRow[0]
          action=2
        }
        currentRow[n]=best
        if (n===initialNode) {
          values[b]=best
          actions[b]=protectStart && best>floor[0] ? 3 : action
        }
      }
    }
    return {values,baseline:fixedKeep(start,oldBackup),initial:b=>({value:values[b],action:actions[b] ? {
      type:['stop','enhance','reset','save'][actions[b]],i
    } : stop})}
  }

  let result
  let allocation
  let exact = steps <= 90
  if (exact) try {
    result = joint(steps,current,saved)
  } catch (error) {
    if (error !== cutoff) throw error
    exact = false
  }

  if (!exact) {
    cache.clear()
    const plans = cores.map((_,i)=>perCore(i))
    result = {value:arrangedStop.value,action:stop}
    allocation = [0,0,0]
    for (let a=0;a<=steps;a++) for (let b=0;b<=steps-a;b++) {
      const c = steps-a-b
      const value = plans[0].values[a]+plans[1].values[b]+plans[2].values[c]
      if (better(value,result)) {
        result = {value,action:stop}
        allocation = [a,b,c]
      }
    }
    let gain = 0
    for (const [i,b] of allocation.entries()) {
      const candidate = plans[i].initial(b,true)
      const increase = candidate.value-plans[i].baseline
      if (increase > gain && candidate.action.type !== 'stop') {
        gain = increase
        result.action = candidate.action
      }
    }
    allocation = allocation.map(b=>b*10)
  }
  const i = result.action.i
  const move = moves[current[i]]
  return {...result, baseline:arrangedStop.value, exact, allocation, recommended,
    arrangement, arrangedStop, currentValue:arrangement.value,
    restore: arrangedStop.options.flatMap((option,j)=>option.restore?[j]:[]),
    cost: result.action.type==='enhance' ? move.cost*10 : 0,
    outcomes: result.action.type==='enhance' ? move.outcomes : []
  }
}
if (typeof module !== 'undefined') module.exports = {solve, model, stats}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = ({data}) => {
  try { self.postMessage(solve(data)) }
  catch (error) { self.postMessage({error:error.message}) }
}
