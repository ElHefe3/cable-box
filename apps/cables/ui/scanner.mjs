import { parseBoxPayload, parseManualBoxCode } from './box-code.mjs';
export function createScanner({getUserMedia, Detector, schedule=requestAnimationFrame, cancel=cancelAnimationFrame, onCode, onMessage, parser=parseBoxPayload, invalidMessage='Malformed box code. Check the code and try again.', target='box'}) {
  let stream, timer, active=false;
  function stop(){active=false;if(timer!=null)cancel(timer);stream?.getTracks().forEach(track=>track.stop());stream=null;}
  function accept(value, parser){const code=parser(value);if(!code){onMessage(invalidMessage);return false;}onCode(code);return true;}
  async function start(video) {
    active=true;
    if(!Detector){onMessage('QR scanning is unsupported on this device. Enter the box code below.');return;}
    if(!getUserMedia){onMessage('No camera available. Enter the box code below.');return;}
    try {
      const detector=new Detector({formats:['qr_code']});
      const acquired=await getUserMedia({video:{facingMode:'environment'},audio:false});
      if(!active){acquired.getTracks().forEach(track=>track.stop());return;}
      stream=acquired;video.srcObject=stream;await video.play();if(!active)return;
      onMessage(`Point the camera at a ${target} QR code.`);
      const loop=async()=>{if(!active)return;try {const found=await detector.detect(video);if(!active)return;if(found.length)accept(found[0].rawValue,parser);} catch { /* Keep scanning when a frame is unavailable. */ } if(active)timer=schedule(loop);};
      timer=schedule(loop);
    } catch(error){if(!active)return;stop();onMessage(error.name==='NotAllowedError'||error.name==='SecurityError'?'Camera permission denied. Allow camera access or enter the box code below.':error.name==='NotFoundError'||error.name==='OverconstrainedError'?'No camera available. Enter the box code below.':'Could not start the camera. Enter the box code below.');}
  }
  return {start,stop,manual:value=>accept(value,parseManualBoxCode)};
}
