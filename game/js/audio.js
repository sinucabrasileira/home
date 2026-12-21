// Geração dos sons por Web Audio.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';

export function ensureAudio() {
        if (!$jogo.audioCtx) $jogo.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if ($jogo.audioCtx.state === 'suspended') $jogo.audioCtx.resume();
      }

export function playSound(type, intensity = 0.6) {
        try {
          $jogo.ensureAudio();
          const now = $jogo.audioCtx.currentTime;
          const osc = $jogo.audioCtx.createOscillator();
          const gain = $jogo.audioCtx.createGain();
          osc.connect(gain);
          gain.connect($jogo.audioCtx.destination);
          if (type === 'cue') {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(190, now);
            osc.frequency.exponentialRampToValueAtTime(55, now + 0.08);
            gain.gain.setValueAtTime(0.35 * intensity, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
            osc.start(now); osc.stop(now + 0.09);
          } else if (type === 'clock') {
            osc.type='sine';osc.frequency.setValueAtTime(660,now);gain.gain.setValueAtTime(.12,now);gain.gain.exponentialRampToValueAtTime(.001,now+.13);osc.start(now);osc.stop(now+.14);
          } else if (type === 'ball') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(920 + Math.random() * 140, now);
            osc.frequency.exponentialRampToValueAtTime(280, now + 0.05);
            gain.gain.setValueAtTime(Math.min(0.45, 0.25 * intensity), now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
            osc.start(now); osc.stop(now + 0.06);
          } else if (type === 'rail') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(150, now);
            osc.frequency.exponentialRampToValueAtTime(45, now + 0.07);
            gain.gain.setValueAtTime(0.18 * intensity, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
            osc.start(now); osc.stop(now + 0.08);
          } else if (type === 'pocket') {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(240, now);
            osc.frequency.exponentialRampToValueAtTime(70, now + 0.18);
            gain.gain.setValueAtTime(0.3, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            osc.start(now); osc.stop(now + 0.22);
          } else if (type === 'reveal') {
            osc.type='triangle';osc.frequency.setValueAtTime(440,now);osc.frequency.exponentialRampToValueAtTime(880,now+.13);
            gain.gain.setValueAtTime(.11*intensity,now);gain.gain.exponentialRampToValueAtTime(.001,now+.25);
            osc.start(now);osc.stop(now+.25);
          } else if (type === 'win') {
            [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
              const o = $jogo.audioCtx.createOscillator(), g = $jogo.audioCtx.createGain();
              o.type = 'triangle';
              o.frequency.setValueAtTime(freq, now + i * 0.09);
              g.gain.setValueAtTime(0.2, now + i * 0.09);
              g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.28);
              o.connect(g); g.connect($jogo.audioCtx.destination);
              o.start(now + i * 0.09); o.stop(now + i * 0.09 + 0.28);
            });
          } else if (type === 'lose') {
            [300, 240, 170].forEach((freq, i) => {
              const o = $jogo.audioCtx.createOscillator(), g = $jogo.audioCtx.createGain();
              o.type = 'sawtooth';
              o.frequency.setValueAtTime(freq, now + i * 0.14);
              g.gain.setValueAtTime(0.15, now + i * 0.14);
              g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.22);
              o.connect(g); g.connect($jogo.audioCtx.destination);
              o.start(now + i * 0.14); o.stop(now + i * 0.14 + 0.22);
            });
          }
        } catch (e) {}
      }

Object.assign($jogo, { ensureAudio, playSound });

export function iniciarContextoAudio() {
      $jogo.audioCtx = null;
}
