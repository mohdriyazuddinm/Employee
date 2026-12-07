import React from 'react';
import { Card } from 'primereact/card';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { Skeleton } from 'primereact/skeleton';
import EmployeeAvatar from './EmployeeAvatar.jsx';
import {
  getDepartmentSeverity,
  formatJoiningDate
} from '../constants/departments.js';

export default function EmployeeCardGrid({
  employees,
  loading,
  onEdit,
  onDelete,
  onAssign
}) {
  if (loading) {
    return (
      <div className="grid">
        {[1, 2, 3, 4, 5, 6].map((idx) => (
          <div key={idx} className="col-12 md:col-6 lg:col-4">
            <Card className="shadow-1">
              <div className="flex align-items-center gap-3 mb-3">
                <Skeleton shape="circle" size="4rem" />
                <div className="flex flex-column gap-2 flex-1">
                  <Skeleton width="75%" height="1.1rem" />
                  <Skeleton width="55%" height="0.85rem" />
                </div>
              </div>
              <Skeleton width="100%" height="2rem" />
            </Card>
          </div>
        ))}
      </div>
    );
  }

  if (employees.length === 0) {
    return (
      <div className="surface-card border-round-xl shadow-1 border-1 surface-border text-center py-6 px-4 text-600">
        <i className="pi pi-id-card text-4xl mb-3 block text-400" />
        <div className="font-semibold text-800">No employees match your filter</div>
        <div className="text-sm mt-1">
          Try clearing the search bar or onboarding a new team member.
        </div>
      </div>
    );
  }

  return (
    <div className="grid">
      {employees.map((emp) => (
        <div key={emp.id} className="col-12 md:col-6 lg:col-4">
          <Card className="employee-grid-card border-round-xl shadow-1 h-full">
            <div className="flex flex-column justify-content-between h-full gap-3">
              <div className="flex align-items-start justify-content-between gap-2">
                <div className="flex align-items-center gap-3 min-w-0">
                  <EmployeeAvatar src={emp.photoUrl} name={emp.name} size="xlarge" className="shadow-2 flex-shrink-0" />
                  <div className="min-w-0">
                    <h3 className="m-0 text-lg font-bold text-900 white-space-nowrap overflow-hidden text-overflow-ellipsis">
                      {emp.name}
                    </h3>
                    <div className="text-sm text-primary font-semibold mt-1">
                      {emp.designation}
                    </div>
                  </div>
                </div>
                <div className="flex flex-column align-items-end gap-1 flex-shrink-0">
                  <Tag
                    value={emp.department}
                    severity={getDepartmentSeverity(emp.department)}
                    rounded
                  />
                  <Tag
                    value={emp.status || 'Active'}
                    severity={emp.status === 'Registered' ? 'warning' : 'success'}
                  />
                </div>
              </div>

              <div className="surface-50 border-round-lg p-3 text-xs text-700 flex flex-column gap-2 border-1 surface-border">
                {emp.userId && (
                  <div className="flex align-items-center gap-2">
                    <i className="pi pi-id-card theme-accent-text" />
                    <span className="font-semibold theme-soft-text">@{emp.userId}</span>
                  </div>
                )}
                <div className="flex align-items-center gap-2">
                  <i className="pi pi-envelope text-primary" />
                  <span className="white-space-nowrap overflow-hidden text-overflow-ellipsis">
                    {emp.email}
                  </span>
                </div>
                <div className="flex align-items-center gap-2">
                  <i className="pi pi-calendar text-primary" />
                  <span>Joined {formatJoiningDate(emp.dateOfJoining)}</span>
                </div>
              </div>

              <div className="flex justify-content-end gap-2 pt-1 flex-wrap">
                {onAssign && (
                  <Button
                    label="Assign"
                    icon="pi pi-briefcase"
                    size="small"
                    outlined
                    severity="warning"
                    onClick={() => onAssign(emp)}
                  />
                )}
                <Button
                  label="Edit"
                  icon="pi pi-pencil"
                  size="small"
                  outlined
                  severity="info"
                  onClick={() => onEdit(emp)}
                />
                <Button
                  label="Delete"
                  icon="pi pi-trash"
                  size="small"
                  outlined
                  severity="danger"
                  onClick={() => onDelete(emp)}
                />
              </div>
            </div>
          </Card>
        </div>
      ))}
    </div>
  );
}
