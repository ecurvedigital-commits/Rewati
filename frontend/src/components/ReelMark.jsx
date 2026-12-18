import React from 'react';
import { BRAND } from '../config/brand';

export default function ReelMark({ size = 24, className = '', alt = `${BRAND.name} Logo` }) {
  return (
    <img
      src={BRAND.logo}
      alt={alt}
      width={size}
      height={size}
      style={{ width: typeof size === 'number' ? `${size}px` : size, height: typeof size === 'number' ? `${size}px` : size }}
      className={`object-contain shrink-0 ${className}`}
    />
  );
}
