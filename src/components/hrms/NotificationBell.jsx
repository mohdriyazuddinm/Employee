import React, { useRef } from 'react';
import { Button } from 'primereact/button';
import { OverlayPanel } from 'primereact/overlaypanel';
import { Tag } from 'primereact/tag';
import { formatJoiningDate } from '../../constants/departments.js';

export default function NotificationBell({
  notifications = [],
  onMarkRead,
  onMarkAllRead,
  onNavigateLeave
}) {
  const panelRef = useRef(null);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleItemClick = async (item) => {
    if (!item.isRead && onMarkRead) {
      await onMarkRead(item.id);
    }
    panelRef.current?.hide();
    if (onNavigateLeave) {
      onNavigateLeave(item);
    }
  };

  return (
    <>
      <div className="relative inline-flex align-items-center">
        <Button
          type="button"
          icon="pi pi-bell"
          rounded
          outlined
          severity={unreadCount > 0 ? 'warning' : 'secondary'}
          size="small"
          onClick={(e) => panelRef.current?.toggle(e)}
          tooltip="Notifications"
          tooltipOptions={{ position: 'bottom' }}
          aria-label="Notifications"
        />
        {unreadCount > 0 && (
          <span
            className="absolute flex align-items-center justify-content-center border-circle text-white font-bold pointer-events-none"
            style={{
              top: '-5px',
              right: '-5px',
              minWidth: '18px',
              height: '18px',
              padding: '0 4px',
              fontSize: '10px',
              backgroundColor: '#ef4444'
            }}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </div>

      <OverlayPanel ref={panelRef} style={{ width: 'min(92vw, 390px)' }}>
        <div className="flex flex-column gap-2">
          <div className="flex align-items-center justify-content-between pb-2 border-bottom-1 surface-border">
            <div className="flex align-items-center gap-2">
              <i className="pi pi-bell theme-accent-text" />
              <span className="font-bold text-sm text-900">Notifications</span>
              {unreadCount > 0 && <Tag value={`${unreadCount} new`} severity="danger" />}
            </div>
            {unreadCount > 0 && (
              <Button
                type="button"
                label="Mark all read"
                text
                size="small"
                className="p-0 text-xs"
                onClick={onMarkAllRead}
              />
            )}
          </div>

          {notifications.length === 0 ? (
            <div className="py-4 text-center text-xs text-500">
              You are all caught up! No notifications yet.
            </div>
          ) : (
            <div className="flex flex-column gap-2 overflow-y-auto" style={{ maxHeight: '340px' }}>
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleItemClick(n)}
                  className={`text-left p-2.5 border-round-lg border-1 cursor-pointer transition-colors ${
                    n.isRead
                      ? 'surface-0 surface-border opacity-75'
                      : 'bg-indigo-50 border-indigo-200'
                  }`}
                >
                  <div className="flex align-items-center justify-content-between gap-2 mb-1">
                    <Tag value={n.category || 'LEAVE'} severity={n.isRead ? 'secondary' : 'info'} className="text-xs" />
                    <span className="text-xs text-500">{formatJoiningDate(n.createdAt)}</span>
                  </div>
                  <div className="text-xs font-bold text-900">{n.title}</div>
                  <div className="text-xs text-700 mt-1 line-height-3">{n.message}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </OverlayPanel>
    </>
  );
}
