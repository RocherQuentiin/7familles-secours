export interface Family {
  id: string;
  name: string;
  color: string;
}

export interface Card {
  id: string;
  family_id: string;
  title: string;
  synonyms: string[];
  image_url: string | null;
  hint: string | null;
}

export interface Room {
  id: string;
  code: string;
  status: 'waiting' | 'playing' | 'finished';
  mode: 'choice' | 'qcm' | 'expert';
  current_turn_player_id: string | null;
  draw_pile: string[];
  last_action: {
    text: string;
    type: 'success' | 'miss' | 'info' | 'family_complete';
    family_id?: string;
    player_name?: string;
    card_id?: string;
    actor_id?: string; // <-- qui a fait l'action
    anim_type?: 'ask_success' | 'ask_miss' | 'good_draw';
    action_key?: string;
  } | null;
  turn_started_at?: string | null;
  duration_minutes?: number | null;
  ends_at?: string | null;
  created_at?: string;
}

export interface Player {
  id: string;
  room_id: string;
  name: string;
  seat_order: number;
  hand: string[];
  completed_families: string[];
  is_host: boolean;
  joined_at?: string;
}