import React, { useState, useMemo } from 'react';
import { Card } from 'primereact/card';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { Avatar } from 'primereact/avatar';
import { Tag } from 'primereact/tag';
import { TabView, TabPanel } from 'primereact/tabview';
import { OrganizationChart } from 'primereact/organizationchart';
import { DEPARTMENT_FILTER_OPTIONS, getDepartmentSeverity, getInitials } from '../../constants/departments.js';

export default function DirectoryOrgModule({ directory = [] }) {
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('ALL');

  const filtered = useMemo(() => {
    return directory.filter((emp) => {
      const matchDept = dept === 'ALL' || emp.department === dept;
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        emp.name?.toLowerCase().includes(q) ||
        emp.designation?.toLowerCase().includes(q) ||
        emp.email?.toLowerCase().includes(q) ||
        emp.userId?.toLowerCase().includes(q);
      return matchDept && matchSearch;
    });
  }, [directory, search, dept]);

  // Build interactive PrimeReact OrganizationChart tree grouped by Department
  const orgTreeData = useMemo(() => {
    const deptGroups = {};
    directory.forEach((emp) => {
      const d = emp.department || 'General';
      if (!deptGroups[d]) deptGroups[d] = [];
      deptGroups[d].push(emp);
    });

    const deptNodes = Object.entries(deptGroups).map(([deptName, members]) => ({
      expanded: true,
      type: 'department',
      data: { label: deptName, count: members.length },
      children: members.map((m) => ({
        type: 'person',
        data: m
      }))
    }));

    return [
      {
        expanded: true,
        type: 'root',
        data: { label: 'TeamPulse Organization', subtitle: `${directory.length} Active Staff` },
        children: deptNodes
      }
    ];
  }, [directory]);

  const nodeTemplate = (node) => {
    if (node.type === 'root') {
      return (
        <div className="text-center px-2">
          <div className="font-black text-sm theme-soft-text">{node.data.label}</div>
          <div className="text-xs text-600 mt-1">{node.data.subtitle}</div>
        </div>
      );
    }
    if (node.type === 'department') {
      return (
        <div className="text-center px-2">
          <Tag value={node.data.label} severity={getDepartmentSeverity(node.data.label)} rounded />
          <div className="text-xs font-semibold text-600 mt-1">{node.data.count} Member(s)</div>
        </div>
      );
    }
    const emp = node.data;
    return (
      <div className="flex flex-column align-items-center text-center gap-1" style={{ minWidth: '130px' }}>
        {emp.photoUrl ? (
          <Avatar image={emp.photoUrl} shape="circle" size="large" />
        ) : (
          <Avatar label={getInitials(emp.name)} shape="circle" size="large" style={{ background: 'var(--theme-gradient)', color: '#fff', fontWeight: 700 }} />
        )}
        <div className="font-bold text-xs text-900 mt-1">{emp.name}</div>
        <div className="text-xs text-600">{emp.designation}</div>
      </div>
    );
  };

  return (
    <div className="flex flex-column gap-4 animate-fade-up">
      <div className="hrms-page-banner">
        <div className="flex align-items-center gap-3">
          <div className="hrms-banner-icon">
            <i className="pi pi-sitemap text-xl" />
          </div>
          <div>
            <h2 className="m-0 text-2xl font-black text-900">Employee Directory &amp; Interactive Org Chart</h2>
            <p className="m-0 text-xs text-600 mt-1">Explore team hierarchy and connect across departments</p>
          </div>
        </div>
      </div>

      <Card className="hrms-card">
        <TabView>
          <TabPanel header="Interactive Org Chart" leftIcon="pi pi-sitemap mr-2">
            <div className="overflow-x-auto py-3">
              {orgTreeData[0].children.length > 0 ? (
                <OrganizationChart value={orgTreeData} nodeTemplate={nodeTemplate} />
              ) : (
                <div className="text-center py-4 text-600">No employees found in organization chart.</div>
              )}
            </div>
          </TabPanel>

          <TabPanel header={`People Directory (${filtered.length})`} leftIcon="pi pi-users mr-2">
            <div className="flex flex-wrap gap-3 mb-4">
              <span className="p-input-icon-left flex-1" style={{ minWidth: '220px' }}>
                <i className="pi pi-search theme-accent-text" />
                <InputText
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, User ID, email, or role..."
                  className="w-full custom-input"
                />
              </span>
              <Dropdown value={dept} options={DEPARTMENT_FILTER_OPTIONS} onChange={(e) => setDept(e.value)} style={{ minWidth: '180px' }} />
            </div>

            <div className="grid">
              {filtered.map((emp) => (
                <div key={emp.id} className="col-12 md:col-6 lg:col-4">
                  <div className="p-3 border-round-xl border-1 theme-card-border bg-white h-full flex flex-column gap-2">
                    <div className="flex align-items-center gap-3">
                      {emp.photoUrl ? (
                        <Avatar image={emp.photoUrl} size="large" shape="circle" />
                      ) : (
                        <Avatar label={getInitials(emp.name)} size="large" shape="circle" style={{ background: 'var(--theme-gradient)', color: '#fff', fontWeight: 700 }} />
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-900 white-space-nowrap overflow-hidden text-overflow-ellipsis">{emp.name}</div>
                        <div className="text-xs text-600">{emp.designation}</div>
                      </div>
                    </div>
                    <div className="flex align-items-center justify-content-between pt-2 border-top-1 surface-border text-xs">
                      <Tag value={emp.department} severity={getDepartmentSeverity(emp.department)} rounded />
                      <span className="theme-soft-text font-semibold">@{emp.userId || 'staff'}</span>
                    </div>
                    <div className="text-xs text-600 white-space-nowrap overflow-hidden text-overflow-ellipsis">
                      <i className="pi pi-envelope mr-1 theme-accent-text" />{emp.email}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </TabPanel>
        </TabView>
      </Card>
    </div>
  );
}
