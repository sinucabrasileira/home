// Dimensões, constantes de física e funções matemáticas.
// $jogo é o contexto compartilhado (não é uma variável global do navegador).
import { jogo as $jogo } from './estado.js';



export function iniciarConstantes() {
      $jogo.IMAGE_X = 20;
      $jogo.IMAGE_Y = 18;
      $jogo.IMAGE_SCALE = 2;
      $jogo.LOGICAL_W = 1122;
      $jogo.LOGICAL_H = 644;
      $jogo.pt = (x, y) => ({ x: (x - $jogo.IMAGE_X) * $jogo.IMAGE_SCALE, y: (y - $jogo.IMAGE_Y) * $jogo.IMAGE_SCALE });
      $jogo.PLAY_X = $jogo.pt(52.5, 0).x;
      $jogo.PLAY_Y = $jogo.pt(0, 51.5).y;
      $jogo.PLAY_W = $jogo.pt(549.5, 0).x - $jogo.PLAY_X;
      $jogo.PLAY_H = $jogo.pt(0, 306.5).y - $jogo.PLAY_Y;
      $jogo.BALL_R = 14;
      $jogo.ROLL_DECEL = 0.045;
      $jogo.ROLL_DRAG = 0.0042;
      $jogo.STOP_SPEED = 0.005;
      $jogo.MAX_SHOT_SPEED = 32.0;
      $jogo.MIN_SHOT_SPEED = 0.40;
      $jogo.POWER_EXPONENT = 1.20;
      $jogo.CURVE_DECAY = 0.994;
}

export function iniciarUtilitarios() {
      $jogo.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
      $jogo.radians = v => v * Math.PI / 180;
}
