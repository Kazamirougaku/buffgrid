import { useEffect, useRef, useState } from 'react';
import { Film, Play } from 'lucide-react';
import type { ExerciseDefinition, ThemeConfig } from '../types/domain';

interface ExerciseMotionStageProps {
  exercise: ExerciseDefinition;
  theme: ThemeConfig;
}

type MotionArchetype =
  | 'preacher_curl'
  | 'curl'
  | 'bench_press'
  | 'incline_press'
  | 'vertical_press'
  | 'vertical_pull'
  | 'horizontal_row'
  | 'fly'
  | 'triceps_pushdown'
  | 'triceps_overhead'
  | 'squat'
  | 'hip_hinge'
  | 'leg_extension'
  | 'leg_curl'
  | 'hip_thrust'
  | 'calf'
  | 'core'
  | 'stretch_wall'
  | 'stretch_roller'
  | 'stretch_ball'
  | 'stretch_mat';

function resolveArchetype(ex: ExerciseDefinition): MotionArchetype {
  if (ex.body_part === 'stretch') {
    const prop = ex.default_settings?.prop ?? '';
    if (prop.includes('滾筒')) return 'stretch_roller';
    if (prop.includes('球')) return 'stretch_ball';
    if (prop.includes('牆')) return 'stretch_wall';
    return 'stretch_mat';
  }
  if (ex.id.includes('preacher') || ex.default_settings?.support === '牧師椅') {
    return 'preacher_curl';
  }
  const p = ex.movement_pattern;
  if (p === 'incline_press') return 'incline_press';
  if (p === 'horizontal_press' || p === 'close_grip_press' || p === 'dip') return 'bench_press';
  if (p === 'vertical_press') return 'vertical_press';
  if (p === 'vertical_pull') return 'vertical_pull';
  if (p === 'horizontal_row' || p === 'upper_back_row' || p === 'face_pull') return 'horizontal_row';
  if (
    p === 'chest_fly' ||
    p === 'lower_chest_fly' ||
    p === 'upper_chest_fly' ||
    p === 'lateral_raise' ||
    p === 'rear_delt_fly' ||
    p === 'front_raise'
  ) {
    return 'fly';
  }
  if (p === 'triceps_pushdown') return 'triceps_pushdown';
  if (p === 'triceps_overhead' || p === 'pullover') return 'triceps_overhead';
  if (p.includes('curl') || p.includes('wrist')) return 'curl';
  if (p === 'squat' || p === 'leg_press' || p === 'single_leg_squat') return 'squat';
  if (p === 'hip_hinge' || p === 'spinal_extension') return 'hip_hinge';
  if (p === 'knee_extension') return 'leg_extension';
  if (p === 'knee_flexion') return 'leg_curl';
  if (p === 'hip_thrust' || p === 'hip_abduction' || p === 'hip_adduction') return 'hip_thrust';
  if (p.includes('calf') || p === 'ankle_dorsiflexion') return 'calf';
  return 'core';
}

const ARCHETYPE_BADGE: Record<MotionArchetype, string> = {
  preacher_curl: '牧師椅斜托坐姿・屈肘軌跡',
  curl: '手肘固定・前臂捲舉軌跡',
  bench_press: '仰臥起橋・垂直推舉軌跡',
  incline_press: '30° 上斜椅・鎖骨推舉軌跡',
  vertical_press: '坐／站姿過頭推舉軌跡',
  vertical_pull: '鎖腿沉肩・垂直下拉軌跡',
  horizontal_row: '脊椎中立・水平後拉軌跡',
  fly: '手肘微彎・弧線開合軌跡',
  triceps_pushdown: '大臂貼身・下壓鎖直軌跡',
  triceps_overhead: '過頭伸展・肘伸直軌跡',
  squat: '足中受力・屈膝深蹲軌跡',
  hip_hinge: '平背鎖核・臀部後推軌跡',
  leg_extension: '坐姿靠背・膝伸展踢起',
  leg_curl: '壓墊鎖腿・向後勾腿軌跡',
  hip_thrust: '肩胛靠椅・水平頂髖軌跡',
  calf: '底部停頓・全行程提踵',
  core: '骨盆穩定・核心捲屈／抗伸展',
  stretch_wall: '牆壁／門框支撐・靜態伸展',
  stretch_roller: '泡棉滾筒・慢速筋膜滾壓',
  stretch_ball: '按摩球定點・深層壓釋放',
  stretch_mat: '瑜珈墊・深呼吸靜態延展',
};

export function ExerciseMotionStage({ exercise, theme }: ExerciseMotionStageProps) {
  const [playing, setPlaying] = useState(true);
  const [customMediaUrl, setCustomMediaUrl] = useState<string | null>(
    exercise.media.animation || exercise.media.start_image || null
  );
  const [frozenFrameUrl, setFrozenFrameUrl] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Auto-probe drop-in animation files in /assets/exercises/<id>.(gif|webp)
  useEffect(() => {
    let active = true;
    setPlaying(true);
    setFrozenFrameUrl(null);
    const explicit = exercise.media.animation || exercise.media.start_image || null;
    if (explicit) {
      setCustomMediaUrl(explicit);
      return;
    }
    setCustomMediaUrl(null);

    const candidates = [
      `./assets/exercises/${exercise.id}.gif`,
      `./assets/exercises/${exercise.id}.webp`,
    ];

    (async () => {
      for (const url of candidates) {
        try {
          const res = await fetch(url, { method: 'HEAD' });
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.startsWith('image/')) {
            if (active) setCustomMediaUrl(url);
            return;
          }
        } catch {
          // Ignore probe errors
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [exercise.id, exercise.media.animation, exercise.media.start_image]);

  const handleTogglePlay = () => {
    setPlaying((prev) => {
      const next = !prev;
      if (!next && customMediaUrl && imgRef.current) {
        // Freeze GIF onto a static canvas snapshot when pausing
        try {
          const img = imgRef.current;
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 320;
          canvas.height = img.naturalHeight || 240;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            setFrozenFrameUrl(canvas.toDataURL('image/png'));
          }
        } catch {
          setFrozenFrameUrl(null);
        }
      } else if (next) {
        setFrozenFrameUrl(null);
      }
      return next;
    });
  };

  const archetype = resolveArchetype(exercise);
  const accent = theme.accent_primary;
  const sec = theme.accent_secondary;
  const animState = playing ? 'running' : 'paused';

  const renderMotionSvg = () => {
    switch (archetype) {
      case 'preacher_curl':
        return (
          <svg viewBox="0 0 320 170" className="motion-svg" style={{ ['--play-state' as string]: animState }}>
            {/* Floor */}
            <line x1="20" y1="152" x2="300" y2="152" stroke="#364154" strokeWidth="2" />
            {/* Preacher Bench Frame, Seat & Slanted Arm Pad */}
            <path d="M90,152 L90,108 L142,108 M175,152 L175,78" stroke="#64748b" strokeWidth="5" strokeLinecap="round" />
            <rect x="80" y="102" width="54" height="10" rx="4" fill="#334155" stroke="#94a3b8" strokeWidth="1.5" />
            {/* Slanted Preacher Pad */}
            <polygon points="154,66 170,58 206,104 190,112" fill="#273244" stroke={accent} strokeWidth="2" />
            <text x="195" y="128" fill="#94a3b8" fontSize="9" fontWeight="700">牧師椅斜墊</text>
            {/* Seated Lifter Torso, Head & Legs */}
            <circle cx="132" cy="48" r="11" fill="#cbd5e1" />
            <line x1="128" y1="60" x2="112" y2="102" stroke="#e2e8f0" strokeWidth="9" strokeLinecap="round" />
            <path d="M112,104 L142,118 L138,150" fill="none" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            {/* Upper Arm Braced Flat on Slanted Pad */}
            <line x1="134" y1="68" x2="180" y2="95" stroke={accent} strokeWidth="7" strokeLinecap="round" />
            {/* Animated Forearm + EZ Bar Pivoting Around Elbow (180,95) */}
            <g className="anim-pivot-curl" style={{ transformOrigin: '180px 95px' }}>
              <line x1="180" y1="95" x2="226" y2="108" stroke="#f8fafc" strokeWidth="6" strokeLinecap="round" />
              <circle cx="230" cy="109" r="9" fill={accent} stroke="#0b0d10" strokeWidth="2" />
              <circle cx="230" cy="109" r="3" fill="#0b0d10" />
            </g>
            {/* Motion Arc Hint */}
            <path d="M236,96 A52,52 0 0,0 198,46" fill="none" stroke={sec} strokeWidth="2" strokeDasharray="4 3" />
            <polygon points="196,42 204,47 195,52" fill={sec} />
            <text x="26" y="28" fill="#cbd5e1" fontSize="10" fontWeight="700">腋下貼緊斜墊上緣</text>
          </svg>
        );

      case 'bench_press':
      case 'incline_press': {
        const isIncline = archetype === 'incline_press';
        return (
          <svg viewBox="0 0 320 170" className="motion-svg" style={{ ['--play-state' as string]: animState }}>
            <line x1="20" y1="152" x2="300" y2="152" stroke="#364154" strokeWidth="2" />
            {/* Bench */}
            {isIncline ? (
              <>
                <line x1="88" y1="152" x2="108" y2="94" stroke="#64748b" strokeWidth="5" />
                <line x1="210" y1="152" x2="210" y2="118" stroke="#64748b" strokeWidth="5" />
                <line x1="94" y1="86" x2="178" y2="118" stroke="#334155" strokeWidth="10" strokeLinecap="round" />
                <line x1="178" y1="118" x2="220" y2="118" stroke="#334155" strokeWidth="10" strokeLinecap="round" />
                <text x="64" y="138" fill="#94a3b8" fontSize="9" fontWeight="700">30° 上斜椅</text>
              </>
            ) : (
              <>
                <line x1="90" y1="152" x2="90" y2="116" stroke="#64748b" strokeWidth="5" />
                <line x1="216" y1="152" x2="216" y2="116" stroke="#64748b" strokeWidth="5" />
                <rect x="80" y="108" width="146" height="10" rx="4" fill="#334155" stroke="#94a3b8" strokeWidth="1.5" />
              </>
            )}
            {/* Lifter */}
            <circle cx={isIncline ? 108 : 96} cy={isIncline ? 74 : 98} r="10" fill="#cbd5e1" />
            <line
              x1={isIncline ? 118 : 108}
              y1={isIncline ? 84 : 102}
              x2="188"
              y2={isIncline ? 112 : 104}
              stroke="#e2e8f0"
              strokeWidth="9"
              strokeLinecap="round"
            />
            <path d="M188,108 L234,114 L242,150" fill="none" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            {/* Animated Press Bar & Arms */}
            <g className="anim-slide-up">
              <line x1={isIncline ? 142 : 140} y1={isIncline ? 92 : 100} x2={isIncline ? 142 : 140} y2="44" stroke={accent} strokeWidth="6" strokeLinecap="round" />
              <line x1="114" y1="44" x2="170" y2="44" stroke="#f8fafc" strokeWidth="4" strokeLinecap="round" />
              <circle cx="142" cy="44" r="10" fill={accent} stroke="#0b0d10" strokeWidth="2" />
            </g>
            <path d="M184,84 L184,42" stroke={sec} strokeWidth="2" strokeDasharray="4 3" />
            <polygon points="184,36 179,45 189,45" fill={sec} />
          </svg>
        );
      }

      case 'vertical_pull':
        return (
          <svg viewBox="0 0 320 170" className="motion-svg" style={{ ['--play-state' as string]: animState }}>
            <line x1="20" y1="152" x2="300" y2="152" stroke="#364154" strokeWidth="2" />
            {/* Pulldown Tower */}
            <path d="M160,14 L236,14 L236,152" fill="none" stroke="#475569" strokeWidth="5" />
            <rect x="132" y="106" width="56" height="9" rx="4" fill="#334155" />
            <line x1="160" y1="115" x2="160" y2="152" stroke="#475569" strokeWidth="5" />
            {/* Lifter Seated */}
            <circle cx="160" cy="64" r="10" fill="#cbd5e1" />
            <line x1="160" y1="75" x2="160" y2="108" stroke="#e2e8f0" strokeWidth="10" strokeLinecap="round" />
            <path d="M160,108 L188,118 L192,150" fill="none" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
            {/* Animated Bar & Arms */}
            <g className="anim-slide-down">
              <line x1="160" y1="14" x2="160" y2="38" stroke="#94a3b8" strokeWidth="2" strokeDasharray="3 2" />
              <line x1="116" y1="38" x2="204" y2="38" stroke={accent} strokeWidth="4.5" strokeLinecap="round" />
              <line x1="146" y1="76" x2="122" y2="38" stroke="#f8fafc" strokeWidth="5.5" strokeLinecap="round" />
              <line x1="174" y1="76" x2="198" y2="38" stroke="#f8fafc" strokeWidth="5.5" strokeLinecap="round" />
            </g>
            <path d="M96,42 L96,84" stroke={sec} strokeWidth="2" strokeDasharray="4 3" />
            <polygon points="96,90 91,81 101,81" fill={sec} />
          </svg>
        );

      case 'horizontal_row':
        return (
          <svg viewBox="0 0 320 170" className="motion-svg" style={{ ['--play-state' as string]: animState }}>
            <line x1="20" y1="152" x2="300" y2="152" stroke="#364154" strokeWidth="2" />
            {/* Cable Stack & Seat */}
            <rect x="34" y="34" width="22" height="118" rx="4" fill="#273244" stroke="#64748b" strokeWidth="2" />
            <rect x="150" y="114" width="76" height="10" rx="4" fill="#334155" />
            <line x1="188" y1="124" x2="188" y2="152" stroke="#475569" strokeWidth="5" />
            {/* Lifter */}
            <circle cx="192" cy="58" r="10" fill="#cbd5e1" />
            <line x1="192" y1="70" x2="192" y2="112" stroke="#e2e8f0" strokeWidth="10" strokeLinecap="round" />
            <path d="M188,114 L126,122 L84,126" fill="none" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
            {/* Animated Row Pull */}
            <g className="anim-slide-right">
              <line x1="56" y1="92" x2="132" y2="92" stroke="#94a3b8" strokeWidth="2" strokeDasharray="3 2" />
              <line x1="190" y1="80" x2="132" y2="92" stroke={accent} strokeWidth="6" strokeLinecap="round" />
              <circle cx="132" cy="92" r="6" fill={accent} />
            </g>
            <path d="M126,64 L168,64" stroke={sec} strokeWidth="2" strokeDasharray="4 3" />
            <polygon points="174,64 165,59 165,69" fill={sec} />
          </svg>
        );

      case 'squat':
      case 'hip_hinge':
        return (
          <svg viewBox="0 0 320 170" className="motion-svg" style={{ ['--play-state' as string]: animState }}>
            <line x1="20" y1="152" x2="300" y2="152" stroke="#364154" strokeWidth="2" />
            {/* Static Foot Anchor */}
            <line x1="146" y1="150" x2="178" y2="150" stroke="#94a3b8" strokeWidth="6" strokeLinecap="round" />
            {/* Animated Vertical Squat / Hinge Torso */}
            <g className="anim-slide-down">
              <circle cx="160" cy="40" r="10" fill="#cbd5e1" />
              <line x1="160" y1="52" x2={archetype === 'hip_hinge' ? 146 : 156} y2="98" stroke="#e2e8f0" strokeWidth="10" strokeLinecap="round" />
              <line x1={archetype === 'hip_hinge' ? 146 : 156} y1="98" x2="162" y2="148" stroke="#94a3b8" strokeWidth="8" strokeLinecap="round" />
              <circle cx="160" cy={archetype === 'hip_hinge' ? 106 : 56} r="11" fill={accent} stroke="#0b0d10" strokeWidth="2" />
            </g>
            <path d="M214,50 L214,104" stroke={sec} strokeWidth="2" strokeDasharray="4 3" />
            <polygon points="214,110 209,101 219,101" fill={sec} />
            <polygon points="214,44 209,53 219,53" fill={sec} />
          </svg>
        );

      case 'leg_extension':
      case 'leg_curl':
        return (
          <svg viewBox="0 0 320 170" className="motion-svg" style={{ ['--play-state' as string]: animState }}>
            <line x1="20" y1="152" x2="300" y2="152" stroke="#364154" strokeWidth="2" />
            {/* Machine Seat & Backrest */}
            <rect x="98" y="54" width="12" height="58" rx="4" fill="#334155" stroke="#94a3b8" strokeWidth="1.5" />
            <rect x="106" y="102" width="66" height="10" rx="4" fill="#334155" stroke="#94a3b8" strokeWidth="1.5" />
            <line x1="138" y1="112" x2="138" y2="152" stroke="#475569" strokeWidth="5" />
            {/* Lifter */}
            <circle cx="122" cy="48" r="10" fill="#cbd5e1" />
            <line x1="122" y1="60" x2="122" y2="100" stroke="#e2e8f0" strokeWidth="10" strokeLinecap="round" />
            <line x1="122" y1="100" x2="174" y2="100" stroke="#94a3b8" strokeWidth="8" strokeLinecap="round" />
            {/* Pivoting Lower Leg */}
            <g className="anim-pivot-kick" style={{ transformOrigin: '174px 100px' }}>
              <line x1="174" y1="100" x2="178" y2="144" stroke={accent} strokeWidth="8" strokeLinecap="round" />
              <circle cx="182" cy="138" r="8" fill={sec} />
            </g>
            <path d="M192,140 A44,44 0 0,0 220,104" fill="none" stroke={sec} strokeWidth="2" strokeDasharray="4 3" />
          </svg>
        );

      case 'stretch_roller':
        return (
          <svg viewBox="0 0 320 170" className="motion-svg" style={{ ['--play-state' as string]: animState }}>
            <line x1="20" y1="146" x2="300" y2="146" stroke="#364154" strokeWidth="2" />
            {/* Yoga Mat */}
            <rect x="44" y="140" width="232" height="6" rx="3" fill="#273244" />
            {/* Foam Roller */}
            <circle cx="164" cy="126" r="14" fill={accent} stroke="#0b0d10" strokeWidth="2.5" />
            <circle cx="164" cy="126" r="5" fill="#0b0d10" />
            <text x="142" y="160" fill="#94a3b8" fontSize="9" fontWeight="700">泡棉滾筒</text>
            {/* Rolling Body */}
            <g className="anim-slide-right">
              <circle cx="102" cy="96" r="10" fill="#cbd5e1" />
              <path d="M112,100 Q158,114 210,112 L248,136" fill="none" stroke="#e2e8f0" strokeWidth="9" strokeLinecap="round" />
              <line x1="116" y1="104" x2="96" y2="138" stroke="#94a3b8" strokeWidth="6" strokeLinecap="round" />
            </g>
            <path d="M132,74 L196,74" stroke={sec} strokeWidth="2" strokeDasharray="4 3" />
            <polygon points="202,74 193,69 193,79" fill={sec} />
            <polygon points="126,74 135,69 135,79" fill={sec} />
          </svg>
        );

      case 'stretch_wall':
      case 'stretch_ball':
        return (
          <svg viewBox="0 0 320 170" className="motion-svg" style={{ ['--play-state' as string]: animState }}>
            <line x1="20" y1="152" x2="300" y2="152" stroke="#364154" strokeWidth="2" />
            {/* Wall */}
            <rect x="230" y="16" width="18" height="136" fill="#273244" stroke="#64748b" strokeWidth="2" />
            <text x="254" y="88" fill="#94a3b8" fontSize="9" fontWeight="700">牆壁</text>
            {archetype === 'stretch_ball' && (
              <circle cx="222" cy="72" r="8" fill={sec} stroke="#0b0d10" strokeWidth="1.5" />
            )}
            {/* Stretching Person */}
            <g className="anim-breathe">
              <circle cx="176" cy="52" r="10" fill="#cbd5e1" />
              <line x1="176" y1="64" x2="162" y2="108" stroke="#e2e8f0" strokeWidth="9" strokeLinecap="round" />
              <line x1="178" y1="72" x2="226" y2="72" stroke={accent} strokeWidth="6" strokeLinecap="round" />
              <line x1="162" y1="108" x2="188" y2="150" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
              <line x1="162" y1="108" x2="128" y2="150" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
            </g>
            <text x="32" y="34" fill="#cbd5e1" fontSize="10" fontWeight="700">
              {archetype === 'stretch_ball' ? '按摩球靠牆定點深呼吸釋放' : '靠牆靜態延展 30~45 秒'}
            </text>
          </svg>
        );

      case 'stretch_mat':
        return (
          <svg viewBox="0 0 320 170" className="motion-svg" style={{ ['--play-state' as string]: animState }}>
            <line x1="20" y1="146" x2="300" y2="146" stroke="#364154" strokeWidth="2" />
            <rect x="44" y="140" width="232" height="6" rx="3" fill="#273244" stroke={accent} strokeOpacity="0.4" />
            <g className="anim-breathe">
              <circle cx="110" cy="88" r="10" fill="#cbd5e1" />
              <path d="M118,98 Q154,132 204,132 L252,136" fill="none" stroke={accent} strokeWidth="9" strokeLinecap="round" />
              <line x1="126" y1="104" x2="122" y2="138" stroke="#e2e8f0" strokeWidth="6" strokeLinecap="round" />
            </g>
            <text x="36" y="34" fill="#cbd5e1" fontSize="10" fontWeight="700">瑜珈墊靜態伸展・配合慢吐氣放鬆</text>
          </svg>
        );

      default:
        // Generic crisp animated limb/weight motion (curl, fly, pushdown, overhead, press, thrust, calf, core)
        return (
          <svg viewBox="0 0 320 170" className="motion-svg" style={{ ['--play-state' as string]: animState }}>
            <line x1="20" y1="152" x2="300" y2="152" stroke="#364154" strokeWidth="2" />
            <circle cx="160" cy="44" r="10" fill="#cbd5e1" />
            <line x1="160" y1="56" x2="160" y2="106" stroke="#e2e8f0" strokeWidth="10" strokeLinecap="round" />
            <line x1="160" y1="106" x2="144" y2="150" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
            <line x1="160" y1="106" x2="176" y2="150" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
            <g className="anim-pivot-arm" style={{ transformOrigin: '160px 66px' }}>
              <line x1="160" y1="66" x2="210" y2="86" stroke={accent} strokeWidth="6.5" strokeLinecap="round" />
              <circle cx="216" cy="88" r="8" fill={accent} stroke="#0b0d10" strokeWidth="2" />
            </g>
            <g className="anim-pivot-arm-left" style={{ transformOrigin: '160px 66px' }}>
              <line x1="160" y1="66" x2="110" y2="86" stroke={accent} strokeWidth="6.5" strokeLinecap="round" />
              <circle cx="104" cy="88" r="8" fill={accent} stroke="#0b0d10" strokeWidth="2" />
            </g>
            <path d="M224,84 A60,60 0 0,0 202,38" fill="none" stroke={sec} strokeWidth="2" strokeDasharray="4 3" />
          </svg>
        );
    }
  };

  return (
    <div className="card-elevated" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800 }}>
          <Film size={14} color={theme.accent_primary} />
          動作示範動畫
        </div>
        <span className="badge" style={{ fontSize: 10 }}>
          {customMediaUrl ? '實拍動圖' : ARCHETYPE_BADGE[archetype]}
        </span>
      </div>

      <button
        type="button"
        className="motion-stage-box"
        onClick={handleTogglePlay}
        aria-label={playing ? '點擊暫停示範動畫' : '點擊播放示範動畫'}
      >
        {customMediaUrl ? (
          <img
            ref={imgRef}
            src={!playing && frozenFrameUrl ? frozenFrameUrl : customMediaUrl}
            alt={exercise.names.zh}
            className="motion-media-img"
          />
        ) : (
          renderMotionSvg()
        )}

        {!playing && (
          <div className="motion-paused-overlay">
            <span className="motion-paused-pill">
              <Play size={16} fill="currentColor" /> 已暫停
            </span>
          </div>
        )}
      </button>

      <div className="muted" style={{ fontSize: 10, textAlign: 'right' }}>
        <code>assets/exercises/{exercise.id}.gif</code>
      </div>
    </div>
  );
}
