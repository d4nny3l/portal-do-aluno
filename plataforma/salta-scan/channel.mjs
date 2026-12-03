// SALTA SCAN: connection carries lifecycle bits only, never identity or documents.
const prefix = 'salta-scan-v1:';
const valid = token => /^[a-f0-9]{48}$/.test(token || '');
function key() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, '0')).join('');
}
export function launcher({ button, status, target, check, grant }) {
  let channel, timer, generation = 0, handshaken, peer;
  const revoke = () => {
    ++generation; clearTimeout(timer);
    if (channel) { channel.postMessage('revoke'); channel.close(); channel = null; }
  };
  function open() {
    if (!grant()) return;
    if (channel) { status.textContent = 'O scanner já foi aberto em outra aba.'; return; }
    revoke();
    if (!globalThis.BroadcastChannel) { status.textContent = 'O scanner não está disponível neste navegador.'; return; }
    const id = generation, token = key();
    const url = new URL(target, import.meta.url);
    url.hash = token;
    handshaken = false; peer = '';
    const next = channel = new BroadcastChannel(prefix + token);
    const reschedule = (ms) => { clearTimeout(timer); timer = setTimeout(revoke, ms); };
    let checking = false;
    next.onmessage = async ({ data }) => {
      if (!valid(data?.peer) || id !== generation) return;
      if (data.type === 'close' && data.peer === peer) { revoke(); return; }
      if (data.type !== 'ping' || !valid(data.challenge) || checking || (peer && data.peer !== peer)) return;
      peer = data.peer; checking = true;
      try {
        const allowed = grant() && (!check || await check());
        if (id !== generation || channel !== next) return;
        if (!allowed || !grant()) { revoke(); return; }
        handshaken = true;
        next.postMessage({ type:'authorize', peer, challenge:data.challenge });
        status.textContent = '';
        reschedule(180000);
      } catch {
        // The last verified lease remains bounded; a transport error is not invalid auth.
        if(id===generation && channel===next && handshaken)next.postMessage({type:'retry',peer,challenge:data.challenge});
      }
      finally { checking = false; }
    };
    // A null return is normal with noopener; confirmation is the channel handshake.
    window.open(url.href, '_blank', 'noopener,noreferrer');
    status.textContent = 'Abrindo o scanner em outra aba…';
    timer = setTimeout(() => {
      if (!handshaken) status.textContent = 'Se a aba não abriu, permita pop-ups para a SALTA e tente de novo.';
      revoke();
    }, 20000);
  }
  addEventListener('pagehide', revoke);
  button.addEventListener('click', open);
  return Object.freeze({ revoke });
}
export function scannerAccess(onAuthorize, onRevoke, onRenewal) {
  const id = location.hash.slice(1);
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  if (!valid(id) || !globalThis.BroadcastChannel || window.opener || window.top !== window) return false;
  const channel = new BroadcastChannel(prefix + id);
  const peer = key();
  let timer, ping, outstanding, lastBeat = 0, closed = false, active = false;
  function close(notify = true) {
    if (closed) return;
    closed = true;
    clearTimeout(timer); clearInterval(ping);
    if (notify) channel.postMessage({ type:'close', peer });
    channel.close(); onRevoke();
  }
  channel.onmessage = ({ data }) => {
    if (data === 'revoke') { close(false); return; }
    if (closed || data?.peer !== peer || data.challenge !== outstanding || !outstanding) return;
    if (data.type === 'retry') { outstanding=null; if(active)onRenewal(false); return; }
    if (data.type !== 'authorize') return;
    outstanding = null; onRenewal(true);
    clearTimeout(timer);
    timer = setTimeout(close, 120000);
    if (!active) { active = true; onAuthorize(() => close()); }
  };
  const beat = () => {
    if (closed || Date.now()-lastBeat<2500) return;
    lastBeat=Date.now(); outstanding ||= key(); channel.postMessage({ type:'ping', peer, challenge:outstanding });
  };
  timer = setTimeout(close, 20000);
  ping = setInterval(()=>{if(!active||Date.now()-lastBeat>=19000)beat();},3500);
  addEventListener('pagehide', close, { once: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) beat(); });
  beat();
  return true;
}
