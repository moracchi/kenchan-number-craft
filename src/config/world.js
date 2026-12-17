export const WORLD_CONFIG = {
  // 建築エリアの広さ（最初は 30×30 マス）
  SIZE_X: 30,
  SIZE_Z: 30,
  // 建築可能な最大高さ（y = 0 は草原の地面、y = 1..MAX_Y に配置）
  MAX_Y: 32,

  // 初期スポーン位置（ワールド中央手前から北向き）
  SPAWN: {
    x: 15.0,
    y: 1.01,
    z: 22.0,
    yaw: 0,
    pitch: -0.14,
  },

  // プレイヤー物理・マイクラ準拠パラメータ
  PLAYER: {
    RADIUS: 0.3,
    HEIGHT: 1.8,
    EYE_HEIGHT: 1.62,
    SNEAK_EYE_HEIGHT: 1.38,
    WALK_SPEED: 4.7,
    SPRINT_SPEED: 7.2,
    SNEAK_SPEED: 2.2,
    FLY_SPEED: 8.8,
    FLY_SPRINT_SPEED: 14.5,
    GRAVITY: 28.0,
    JUMP_VELOCITY: 8.8,
    REACH_DISTANCE: 6.5,
    ACTION_COOLDOWN: 0.18,
  },

  STORAGE_KEY: 'numberblocks_craft_world_v1',
  SETTINGS_KEY: 'numberblocks_craft_settings_v1',
};
