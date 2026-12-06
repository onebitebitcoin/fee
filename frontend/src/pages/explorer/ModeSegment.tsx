// 살 때/팔 때 전환 세그먼트. 금액 입력 화면(추천 경로·내 경로 찾기·수수료 계산기) 맨 위에 있다.
import { motion } from 'motion/react';
import { SPRING_FAST } from './constants';
import type { PathMode } from '../../types';

// 탐색 방향 — 세그먼트의 표시 순서이자 단일 기준
export const MODE_OPTIONS: { value: PathMode; label: string }[] = [
  { value: 'buy',  label: '살 때' },
  { value: 'sell', label: '팔 때' },
];

interface ModeSegmentProps {
  mode: PathMode;
  onChange: (next: PathMode) => void;
  /** 한 화면에 세그먼트가 둘 이상일 때 선택 배경 애니메이션이 섞이지 않게 화면마다 다르게 준다 */
  layoutId: string;
  disabled?: boolean;
  className?: string;
}

export function ModeSegment({ mode, onChange, layoutId, disabled = false, className = '' }: ModeSegmentProps) {
  return (
    <div className={`seg-ctrl grid grid-cols-2 ${className}`} role="group" aria-label="살 때 / 팔 때">
      {MODE_OPTIONS.map(({ value, label }) => (
        <motion.button
          key={value}
          type="button"
          onClick={() => onChange(value)}
          disabled={disabled}
          aria-pressed={mode === value}
          className={`relative py-2 text-sm font-bold rounded-[8px] transition-colors disabled:opacity-50 ${
            mode === value ? 'text-label-primary' : 'text-label-tertiary'
          }`}
        >
          {mode === value && (
            <motion.div layoutId={layoutId} className="absolute inset-0 bg-sys-card rounded-[8px] shadow-card" transition={SPRING_FAST} />
          )}
          <span className="relative z-10">{label}</span>
        </motion.button>
      ))}
    </div>
  );
}
