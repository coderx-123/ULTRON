import { useState } from 'react';
import './Folder.css';

export default function Folder({
  label = 'Chats',
  items = [],
  onItemClick,
  onItemDelete,
  defaultOpen = true,
  color = '#3d8bff',
  paperColor = '#18181b',
  size = 1
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className={`rb-folder ${open ? 'rb-folder--open' : ''}`}
      style={{
        '--folder-color': color,
        '--paper-color': paperColor,
        transform: `scale(${size})`
      }}
      onClick={() => setOpen((o) => !o)}
    >
      <div className="rb-folder-back">
        <div className="rb-folder-tab">{label}</div>
      </div>

      <div className="rb-folder-papers">
        {items.slice(0, 6).map((item, index) => (
          <div
            key={index}
            className="rb-folder-paper"
            style={{ '--i': index, '--n': Math.max(1, Math.min(items.length, 6)) }}
            onClick={(e) => {
              e.stopPropagation();
              onItemClick?.(item, index);
            }}
          >
            {onItemDelete && (
              <button
                type="button"
                className="rb-folder-paper-close"
                title="Delete chat"
                onClick={(e) => {
                  e.stopPropagation();
                  onItemDelete(item, index);
                }}
              >
                ×
              </button>
            )}
            <span className="rb-folder-paper-title">{item.title || `Item ${index + 1}`}</span>
            {item.description && (
              <span className="rb-folder-paper-desc">{item.description}</span>
            )}
          </div>
        ))}
      </div>

      <div className="rb-folder-front" />
    </div>
  );
}