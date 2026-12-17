// One debounce, local to the mounted application. An immutable operation lives with the composer.
export function autosave({ready,submit,delay=450}){
 let timer=null;
 function cancel(){clearTimeout(timer);timer=null;}
 function schedule(){
   if(timer!==null||!ready())return;
   timer=setTimeout(()=>{timer=null;if(ready())submit();},delay);
 }
 function changed(){cancel();schedule();}
 return {cancel,schedule,changed};
}
export function immutableOperation(path,body,edit,automatic=false){
 return Object.freeze({path,edit,automatic,body:Object.freeze({...body,slots:Object.freeze(body.slots.map(s=>Object.freeze({...s})))})});
}
