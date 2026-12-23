'use client';

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { gsap } from 'gsap';
import './TextLoop.css';

const VIEW_W = 1200;
const VIEW_H = 520;
const CX = VIEW_W / 2;
const CY = VIEW_H / 2;
const EDGE_PAD = 6;

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const wrap = (v, length) => ((v % length) + length) % length;

const circleRadius = (curviness, ribbonWidth) =>
  Math.min(90 + Math.max(0, curviness) * 0.95, Math.max(20, CY - Math.max(0, ribbonWidth) / 2 - EDGE_PAD));

const buildPath = (shape, curviness, ribbonWidth) => {
  const c = Math.max(0, curviness);
  const room = Math.max(20, CY - Math.max(0, ribbonWidth) / 2 - EDGE_PAD);

  switch (shape) {
    case 'circle': {
      const r = circleRadius(curviness, ribbonWidth);
      return `M ${CX - r} ${CY} A ${r} ${r} 0 1 1 ${CX + r} ${CY} A ${r} ${r} 0 1 1 ${CX - r} ${CY} Z`;
    }
    case 'arch': {
      const rise = Math.min(120 + c * 1.1, room * 2);
      return `M 120 ${CY + rise / 2} Q ${CX} ${CY - rise * 1.5} ${VIEW_W - 120} ${CY + rise / 2}`;
    }
    case 'line':
      return `M -320 ${CY} L ${VIEW_W + 320} ${CY}`;
    case 'wave':
    default: {
      const a = Math.min(c * 2.2, room * 2);
      return `M -320 ${CY} Q -160 ${CY - a} 0 ${CY} T 320 ${CY} T 640 ${CY} T 960 ${CY} T 1280 ${CY} T ${VIEW_W + 320} ${CY}`;
    }
  }
};

export default function TextLoop({
  text = 'WELCOME TO ULTRON',
  shape = 'wave',
  path,
  speed = 80,
  direction = 'forward',
  separator = '✦',
  curviness = 32,
  tilt = 0,
  fontSize = 38,
  fontWeight = 800,
  letterSpacing = 3,
  uppercase = true,
  color,
  ribbon = true,
  ribbonColor = '#5227FF',
  ribbonWidth = 68,
  pauseOnHover = true,
  className = '',
  style = {}
}) {
  const rootRef = useRef(null);
  const pathRef = useRef(null);
  const measureRef = useRef(null);
  const headRef = useRef(null);
  const tailRef = useRef(null);
  const progressRef = useRef(0);

  const [metrics, setMetrics] = useState({ length: 0, reps: 1 });

  const rawId = useId();
  const pathId = `text-loop-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const d = useMemo(() => path || buildPath(shape, curviness, ribbonWidth), [path, shape, curviness, ribbonWidth]);
  const fill = color || (ribbon ? '#ffffff' : 'currentColor');
  const transform = tilt ? `rotate(${tilt} ${CX} ${CY})` : undefined;

  const unit = useMemo(() => {
    const base = uppercase ? String(text).toUpperCase() : String(text);
    const gap = separator ? `\u00A0${separator}\u00A0` : '\u00A0\u00A0\u00A0';
    return `${base}${gap}`;
  }, [text, separator, uppercase]);

  const repeatedText = useMemo(() => unit.repeat(metrics.reps), [unit, metrics.reps]);

  const textStyle = useMemo(
    () => ({ fontSize: `${fontSize}px`, fontWeight, letterSpacing: `${letterSpacing}px` }),
    [fontSize, fontWeight, letterSpacing]
  );

  useIsomorphicLayoutEffect(() => {
    const pathEl = pathRef.current;
    const measureEl = measureRef.current;
    if (!pathEl || !measureEl) return undefined;

    let cancelled = false;
    const measure = () => {
      if (cancelled) return;
      try {
        const length = pathEl.getTotalLength();
        const unitWidth = measureEl.getComputedTextLength();
        if (!length) return;
        const reps = unitWidth > 0 ? Math.max(1, Math.round(length / unitWidth)) : 1;
        setMetrics(prev => (prev.length === length && prev.reps === reps ? prev : { length, reps }));
      } catch {
        // ignore if unmounted
      }
    };

    measure();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(measure).catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [d, unit, fontSize, fontWeight, letterSpacing]);

  useIsomorphicLayoutEffect(() => {
    const { length } = metrics;
    const head = headRef.current;
    const tail = tailRef.current;
    const root = rootRef.current;
    if (!head || !tail || !root || !length) return undefined;

    let travel = progressRef.current * length;
    const apply = () => {
      const offset = wrap(travel, length);
      progressRef.current = offset / length;
      head.setAttribute('startOffset', String(offset));
      tail.setAttribute('startOffset', String(offset - length));
    };
    apply();

    const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    const sign = direction === 'reverse' ? -1 : 1;
    const base = reduced ? 0 : Math.max(0, speed) * sign;
    const hover = { scale: 1 };

    const tick = (_, deltaMs) => {
      const dt = Math.min(0.05, deltaMs / 1000);
      const v = base * hover.scale;
      if (Math.abs(v) < 0.01) return;
      travel += v * dt;
      apply();
    };

    if (!reduced) gsap.ticker.add(tick);

    const glide = hovered =>
      gsap.to(hover, {
        scale: hovered ? 0 : 1,
        duration: hovered ? 0.5 : 0.8,
        ease: hovered ? 'power2.out' : 'power2.inOut',
        overwrite: true
      });

    const onEnter = e => {
      if (e.pointerType !== 'touch') glide(true);
    };
    const onLeave = () => glide(false);

    if (pauseOnHover) {
      root.addEventListener('pointerenter', onEnter);
      root.addEventListener('pointerleave', onLeave);
    }

    return () => {
      gsap.ticker.remove(tick);
      if (pauseOnHover) {
        root.removeEventListener('pointerenter', onEnter);
        root.removeEventListener('pointerleave', onLeave);
      }
    };
  }, [metrics, speed, direction, pauseOnHover]);

  return (
    <div ref={rootRef} className={`text-loop${className ? ` ${className}` : ''}`} style={style}>
      <svg
        className="text-loop__svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <defs>
          <path id={pathId} ref={pathRef} d={d} fill="none" />
        </defs>

        {/* Hidden text element used only to measure one unit width */}
        <text ref={measureRef} style={{ ...textStyle, visibility: 'hidden' }} x="-9999" y="-9999">
          {unit}
        </text>

        <g transform={transform}>
          {ribbon && (
            <path
              d={d}
              fill="none"
              stroke={ribbonColor}
              strokeWidth={ribbonWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          <text fill={fill} dominantBaseline="central" style={textStyle}>
            <textPath
              ref={headRef}
              href={`#${pathId}`}
              startOffset="0"
              textLength={metrics.length > 0 ? metrics.length : undefined}
              lengthAdjust="spacing"
            >
              {repeatedText}
            </textPath>
          </text>

          <text fill={fill} dominantBaseline="central" style={textStyle}>
            <textPath
              ref={tailRef}
              href={`#${pathId}`}
              startOffset="0"
              textLength={metrics.length > 0 ? metrics.length : undefined}
              lengthAdjust="spacing"
            >
              {repeatedText}
            </textPath>
          </text>
        </g>
      </svg>
    </div>
  );
}