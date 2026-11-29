import {calculate} from './engine.js?v=heroic-1';
onmessage=({data})=>{try{postMessage({result:calculate(data)});}catch(e){postMessage({error:e.message});}};
