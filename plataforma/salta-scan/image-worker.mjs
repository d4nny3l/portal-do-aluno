import { inspect,render } from './image-core.mjs';
self.onmessage = ({data:{id,task,image,options}}) => {
  try {
    const result = (task==='inspect' ? inspect : render)(image,options);
    self.postMessage({id,result},result.data?[result.data.buffer]:[]);
  } catch {
    self.postMessage({id,failed:true});
  }
};
