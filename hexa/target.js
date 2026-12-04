const form=document.querySelector('#target-form')
const budget=document.querySelector('#target-budget')
const goal=document.querySelector('#target-goal')
const eventField=document.querySelector('#target-event')
const results=document.querySelector('#target-results')
const summary=document.querySelector('#target-summary')
const actionPanel=document.querySelector('#target-action')
const comparisonPanel=document.querySelector('#target-comparison')
const actions=document.querySelector('#target-actions')
const undo=document.querySelector('#target-undo')
const labels=['主词条','副词条 1','副词条 2']
const actionLabels=['收手','继续强化','现在重置']
const preferencesKey='gms-hexa-target-preferences-v1'
const history=[]
let worker
let state

function percentage(value) {
  if (value>0 && value<.000001) return '<0.0001%'
  if (value<1 && value>.999999) return '>99.9999%'
  return new Intl.NumberFormat('zh-CN',{style:'percent',maximumFractionDigits:4}).format(value)
}

function button(text,callback) {
  const item=document.createElement('button')
  item.type='button'
  item.textContent=text
  item.onclick=callback
  actions.append(item)
}

function advance(next) {
  history.push(state)
  run(next)
}

function render(data) {
  const value=data.probability===1 && data.failure>0?'>99.9999%':percentage(data.probability)
  summary.replaceChildren()
  const headline=document.createElement('h2')
  headline.textContent='最高达标概率'
  const metric=document.createElement('p')
  metric.className='score'
  metric.textContent=value
  const details=document.createElement('p')
  details.textContent=`目标主词条 Lv.${state.goal} · 当前 ${state.current.join('/')} · 剩余 ${state.budget.toLocaleString('zh-CN')} 碎片`
  summary.append(headline,metric,details)
  actionPanel.innerHTML='<small>推荐的下一步</small><strong></strong>'
  actionPanel.querySelector('strong').textContent=data.reached?'已达标，收手':actionLabels[data.action]
  const values=[]
  if (data.comparison.enhance!==null) values.push('继续强化后达标 '+percentage(data.comparison.enhance))
  if (data.comparison.reset!==null) values.push('现在重置后达标 '+percentage(data.comparison.reset))
  comparisonPanel.textContent=values.join(' · ')
  actions.replaceChildren()
  if (data.action===1) {
    const help=document.createElement('p')
    help.textContent=`本次消耗 ${data.cost} 碎片。强化后，点选实际升到的词条。`
    actions.append(help)
    for (const outcome of data.outcomes) {
      const next=outcome.reached?'达标':actionLabels[outcome.nextAction]
      button(`${labels[outcome.line]} +1（${percentage(outcome.probability)}），变为 ${outcome.current.join('/')} · ${next}`,
        ()=>advance({...state,current:outcome.current,budget:state.budget-data.cost}))
    }
  }
  if (data.action===2) button('已重置至 0/0/0',()=>advance({...state,current:[0,0,0]}))
  if (!data.reached && data.action===0) comparisonPanel.textContent='剩余碎片已无法达成这个目标。'
  undo.disabled=!history.length
}

function run(next) {
  state=next
  worker?.terminate()
  results.hidden=false
  summary.textContent='正在计算达标概率…'
  actionPanel.textContent=''
  comparisonPanel.textContent=''
  actions.replaceChildren()
  undo.disabled=true
  worker=new Worker('target-worker.js')
  worker.onmessage=({data})=>{
    if (data.error) {
      summary.textContent='计算失败，请重试。'
      undo.disabled=!history.length
    } else render(data)
  }
  worker.onerror=()=>{
    summary.textContent='浏览器未能完成计算，请重试。'
    undo.disabled=!history.length
  }
  worker.postMessage(state)
}

form.addEventListener('submit',e=>{
  e.preventDefault()
  history.length=0
  const input={budget:budget.valueAsNumber,goal:goal.valueAsNumber,event:eventField.checked}
  try {localStorage.setItem(preferencesKey,JSON.stringify(input))} catch {}
  run({...input,current:[0,0,0]})
})
undo.onclick=()=>{
  if (history.length) run(history.pop())
}
try {
  const saved=JSON.parse(localStorage.getItem(preferencesKey))
  if (saved) {
    budget.value=saved.budget
    goal.value=saved.goal
    eventField.checked=saved.event
  }
} catch {}
