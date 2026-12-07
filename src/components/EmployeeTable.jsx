import React from 'react';
import { DataTable } from 'primereact/datatable';
import { Column } from 'primereact/column';
import { Tag } from 'primereact/tag';
import { Button } from 'primereact/button';
import { Skeleton } from 'primereact/skeleton';
import EmployeeAvatar from './EmployeeAvatar.jsx';
import {
  getDepartmentSeverity,
  formatJoiningDate
} from '../constants/departments.js';

export default function EmployeeTable({
  employees,
  loading,
  onEdit,
  onDelete,
  onInspect,
  onAssign
}) {
  const employeeBodyTemplate = (row) => (
    <div className="flex align-items-center gap-3">
      <EmployeeAvatar src={row.photoUrl} name={row.name} size="large" className="shadow-1" />
      <div>
        <div className="font-bold text-900 flex align-items-center gap-2">
          <span>{row.name}</span>
          {row.userId && (
            <span className="text-xs px-2 py-0 border-round-xl theme-soft-pill font-semibold">
              @{row.userId}
            </span>
          )}
        </div>
        <div className="text-600 text-xs">{row.email}</div>
      </div>
    </div>
  );

  const departmentBodyTemplate = (row) => (
    <Tag value={row.department} severity={getDepartmentSeverity(row.department)} rounded />
  );

  const dateBodyTemplate = (row) => (
    <span className="text-700 font-medium">{formatJoiningDate(row.dateOfJoining)}</span>
  );

  const actionsBodyTemplate = (row) => (
    <div className="flex align-items-center gap-2">
      {onAssign && (
        <Button
          icon="pi pi-briefcase"
          rounded
          outlined
          severity="warning"
          size="small"
          onClick={() => onAssign(row)}
          tooltip="Assign Department & Role"
          tooltipOptions={{ position: 'top' }}
        />
      )}
      {onInspect && (
        <Button
          icon="pi pi-eye"
          rounded
          outlined
          severity="success"
          size="small"
          onClick={() => onInspect(row)}
          tooltip="Inspect Employee Data"
          tooltipOptions={{ position: 'top' }}
        />
      )}
      <Button
        icon="pi pi-pencil"
        rounded
        outlined
        severity="info"
        size="small"
        onClick={() => onEdit(row)}
        tooltip="Edit Employee"
        tooltipOptions={{ position: 'top' }}
      />
      <Button
        icon="pi pi-trash"
        rounded
        outlined
        severity="danger"
        size="small"
        onClick={() => onDelete(row)}
        tooltip="Delete Employee"
        tooltipOptions={{ position: 'top' }}
      />
    </div>
  );

  if (loading) {
    return (
      <div className="surface-card p-4 border-round-xl shadow-1 flex flex-column gap-3">
        {[1, 2, 3, 4].map((row) => (
          <div key={row} className="flex align-items-center justify-content-between gap-3">
            <div className="flex align-items-center gap-3 flex-1">
              <Skeleton shape="circle" size="3rem" />
              <div className="flex flex-column gap-2 w-5">
                <Skeleton width="70%" height="1rem" />
                <Skeleton width="50%" height="0.75rem" />
              </div>
            </div>
            <Skeleton width="6rem" height="1.5rem" borderRadius="16px" />
            <Skeleton width="7rem" height="1rem" />
            <Skeleton width="5rem" height="2rem" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="hrms-card overflow-hidden">
      <DataTable
        value={employees}
        paginator={employees.length > 8}
        rows={8}
        rowsPerPageOptions={[5, 8, 15, 30]}
        removableSort
        stripedRows
        emptyMessage={
          <div className="text-center py-6 text-600">
            <i className="pi pi-users text-4xl mb-3 block text-400" />
            <div className="font-semibold text-800">No employees found</div>
            <div className="text-sm mt-1">
              Try adjusting your search or add a new employee to get started.
            </div>
          </div>
        }
        responsiveLayout="scroll"
      >
        <Column
          field="name"
          header="Employee"
          body={employeeBodyTemplate}
          sortable
          style={{ minWidth: '16rem' }}
        />
        <Column
          field="designation"
          header="Designation"
          sortable
          style={{ minWidth: '12rem' }}
        />
        <Column
          field="department"
          header="Department"
          body={departmentBodyTemplate}
          sortable
          style={{ minWidth: '10rem' }}
        />
        <Column
          field="status"
          header="Status"
          body={(row) => (
            <Tag
              value={row.status || 'Active'}
              severity={row.status === 'Registered' ? 'warning' : 'success'}
            />
          )}
          sortable
          style={{ minWidth: '8rem' }}
        />
        <Column
          field="dateOfJoining"
          header="Date of Joining"
          body={dateBodyTemplate}
          sortable
          style={{ minWidth: '10rem' }}
        />
        <Column
          header="Actions"
          body={actionsBodyTemplate}
          exportable={false}
          style={{ width: '8rem' }}
        />
      </DataTable>
    </div>
  );
}
