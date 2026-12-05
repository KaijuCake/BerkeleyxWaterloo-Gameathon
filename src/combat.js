export const MAX_HEALTH = 100;

// Swing progress at the point the held item crosses the center of its arc.
export const SWING_CONTACT = 0.26;
export const STUN_RESISTANCE = 0.8;

// Reach is in campus meters. Cooldown and stun are in seconds of active play.
export const WEAPONS = {
  ruler:    { name: 'Ruler', pose: 1,        reach: 3.2, cooldown: 0.45, stun: 1.1 },
  textbook: { name: 'Textbook', pose: 4,     reach: 2.4, cooldown: 0.85, stun: 2.2 },
  bottle:   { name: 'Water bottle', pose: 3, reach: 7.0, cooldown: 0.62, stun: 1.4 },
  backpack: { name: 'Backpack', pose: 2,     reach: 3.5, cooldown: 0.72, stun: 1.7 },
};

export const ENEMIES = {
  scout:   { name: 'Scout monitor',   damage: 10 },
  prefect: { name: 'Prefect monitor', damage: 18 },
  hunter:  { name: 'Rival hunter',    damage: 28 },
};
