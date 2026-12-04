import React, { useState, useEffect } from 'react';
import { Avatar } from 'primereact/avatar';
import { getInitials } from '../constants/departments.js';

/**
 * Renders an employee avatar image with automatic fallback to gradient initials
 * if no photo exists or if the image URL fails to load.
 */
export default function EmployeeAvatar({
  src,
  name,
  size = 'normal',
  className = '',
  style = {}
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  if (src && !imgFailed) {
    return (
      <Avatar
        image={src}
        size={size}
        shape="circle"
        className={className}
        style={{ objectFit: 'cover', ...style }}
        onImageError={() => setImgFailed(true)}
      />
    );
  }

  return (
    <Avatar
      label={getInitials(name)}
      size={size}
      shape="circle"
      className={className}
      style={{
        background: 'var(--theme-gradient)',
        color: '#ffffff',
        fontWeight: 700,
        ...style
      }}
    />
  );
}
