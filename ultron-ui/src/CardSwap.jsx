'use client';

import React, { useState, useEffect, Children, isValidElement } from 'react';
import './CardSwap.css';

export function Card({ children, className = '', style }) {
  return (
    <div className={`card-swap-inner ${className}`} style={style}>
      {children}
    </div>
  );
}

export default function CardSwap({
  items,
  children,
  delay = 4000,
  width = 420,
  height = 300,
  autoPlay = true,
  pauseOnHover = true,
  activeIndex: controlledIndex,
  onChange,
  className = '',
}) {
  const slides = items?.length
    ? items.map((item, i) => (
        <div key={i} className="card-swap-media">
          <img src={item.image} alt={item.title || `Card ${i + 1}`} />
          {item.title && (
            <div className="card-swap-caption">
              <h3>{item.title}</h3>
              {item.subtitle && <p>{item.subtitle}</p>}
            </div>
          )}
        </div>
      ))
    : Children.toArray(children).filter(isValidElement);

  const count = slides.length;
  const [internalIndex, setInternalIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const current = controlledIndex !== undefined ? controlledIndex % Math.max(count, 1) : internalIndex;

  const setIndex = (next) => {
    const resolved = typeof next === 'function' ? next(current) : next;
    const normalized = ((resolved % count) + count) % count;
    if (controlledIndex === undefined) setInternalIndex(normalized);
    onChange?.(normalized);
  };

  useEffect(() => {
    if (!autoPlay || isPaused || count <= 1) return;
    const id = setInterval(() => setIndex((prev) => prev + 1), delay);
    return () => clearInterval(id);
  }, [autoPlay, isPaused, delay, count, current]);

  if (count === 0) return null;

  return (
    <div
      className={`card-swap-stage ${className}`}
      style={{ width: '100%', maxWidth: width, height }}
      onMouseEnter={() => pauseOnHover && setIsPaused(true)}
      onMouseLeave={() => pauseOnHover && setIsPaused(false)}
    >
      {slides.map((node, i) => {
        const offset = (i - current + count) % count;
        const visible = offset < 4;

        const style = {
          zIndex: count - offset,
          opacity: visible ? Math.max(0.25, 1 - offset * 0.22) : 0,
          transform: `translate3d(${offset * 28}px, ${offset * -22}px, ${-offset * 60}px) scale(${1 - offset * 0.06}) rotate(${offset * 2.2}deg)`,
          pointerEvents: offset === 0 ? 'auto' : 'none',
        };

        return (
          <div
            key={i}
            className={`card-swap-item ${offset === 0 ? 'is-front' : ''}`}
            style={style}
            onClick={() => offset === 0 && setIndex((prev) => prev + 1)}
            title={offset === 0 ? 'Click to swap to next card' : undefined}
          >
            {node}
          </div>
        );
      })}
    </div>
  );
}