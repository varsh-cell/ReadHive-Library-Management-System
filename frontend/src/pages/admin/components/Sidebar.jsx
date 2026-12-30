import React, { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, BookOpen, Users, GraduationCap, BookMarked, AlertCircle,
  LogOut, ChevronDown, ChevronRight, FolderTree, Library, Building2,
  Languages, Store, BookText, CalendarDays
} from 'lucide-react';

const masterItems = [
  { name: 'Books', path: '/admin/books', icon: BookOpen },
  { name: 'Members', icon: Users, children: [
    { name: 'Students', path: '/admin/students', icon: Users },
    { name: 'Faculties', path: '/admin/faculties', icon: GraduationCap },
  ] },
  { name: 'Circulation', path: '/admin/issues', icon: BookMarked },
];

const transactionItems = [
  { name: 'Reservations', path: '/admin/reservations', icon: BookMarked },
  { name: 'Fine Amount', path: '/admin/fines', icon: AlertCircle },
  { name: 'Requests', path: '/admin/requests', icon: BookMarked },
];

const subEntryItems = [
  { name: 'Department', path: '/admin/subentries/department', icon: Building2 },
  { name: 'Language', path: '/admin/subentries/language', icon: Languages },
  { name: 'Vendors', path: '/admin/subentries/vendors', icon: Store },
  { name: 'Subject', path: '/admin/subentries/subject', icon: BookText },
  { name: 'Holiday', path: '/admin/subentries/holiday', icon: CalendarDays },
  { name: 'Publisher', path: '/admin/subentries/publisher', icon: Library },
  { name: 'Students by Academic Year', path: '/admin/subentries/academic-year-students', icon: GraduationCap },
];

export default function AdminSidebar({ onLogout }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [openMenu, setOpenMenu] = useState(null);
  const [transactionsOpen, setTransactionsOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [subEntriesOpen, setSubEntriesOpen] = useState(false);

  const handleLogout = () => {
    localStorage.clear();
    sessionStorage.clear();
    if (onLogout) onLogout();
    navigate('/', { replace: true });
  };

  const isPathActive = (path) => location.pathname === path || location.pathname.startsWith(path + '/');
  const masterActive = masterItems.some(item => item.path ? isPathActive(item.path) : item.children?.some(child => isPathActive(child.path))) ||
    transactionItems.some(item => isPathActive(item.path));
  const subEntriesActive = subEntryItems.some(item => isPathActive(item.path));
  const resourcesActive = isPathActive('/admin/resources');

  const renderChildLinks = (items) => items.map(item => {
    const Icon = item.icon;
    return <NavLink key={item.path} to={item.path}
      className={({ isActive }) => `admin-horizontal-dropdown-link${isActive ? ' active' : ''}`}
      onClick={() => { setOpenMenu(null); setTransactionsOpen(false); setMembersOpen(false); setSubEntriesOpen(false); }}>
      <Icon size={16}/><span>{item.name}</span>
    </NavLink>;
  });

  return <div className="admin-top-nav">
    <div className="admin-top-brand">
      <img src="/readhive-logo.png" alt="ReadHive Logo" />
      <div><div className="admin-top-brand-name">ReadHive</div><div className="admin-top-brand-tagline">Admin Portal</div></div>
    </div>

    <nav className="admin-horizontal-menu" aria-label="Admin navigation">
      <div className={`admin-horizontal-group ${masterActive ? 'has-active' : ''}`}>
        <button className={`admin-horizontal-link ${masterActive ? 'active' : ''}`}
          onClick={() => setOpenMenu(openMenu === 'Master' ? null : 'Master')} aria-expanded={openMenu === 'Master'}>
          <LayoutDashboard size={17}/><span>Master</span><ChevronDown size={14}/>
        </button>
        {openMenu === 'Master' && <div className="admin-horizontal-dropdown">
          {masterItems.map(item => {
            const Icon = item.icon;
            if (item.children) {
              const memberActive = item.children.some(child => isPathActive(child.path));
              return <div className="admin-transactions-group" key={item.name}
                onMouseEnter={() => setMembersOpen(true)} onMouseLeave={() => setMembersOpen(false)}>
                <button type="button" className={`admin-horizontal-dropdown-link admin-transactions-toggle${memberActive ? ' active' : ''}`}
                  onClick={() => setMembersOpen(v => !v)} aria-expanded={membersOpen}>
                  <Icon size={16}/><span>{item.name}</span>{membersOpen ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}
                </button>
                {membersOpen && <div className="admin-transactions-submenu">{renderChildLinks(item.children)}</div>}
              </div>;
            }
            return <NavLink key={item.path} to={item.path}
              className={({ isActive }) => `admin-horizontal-dropdown-link${isActive ? ' active' : ''}`}
              onClick={() => setOpenMenu(null)}>
              <Icon size={16}/><span>{item.name}</span>
            </NavLink>;
          })}
          <div className="admin-transactions-group"
            onMouseEnter={() => setTransactionsOpen(true)} onMouseLeave={() => setTransactionsOpen(false)}>
            <button type="button"
              className={`admin-horizontal-dropdown-link admin-transactions-toggle${transactionItems.some(item => isPathActive(item.path)) ? ' active' : ''}`}
              onClick={() => setTransactionsOpen(v => !v)} aria-expanded={transactionsOpen}>
              <BookMarked size={16}/><span>Transactions</span>{transactionsOpen ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}
            </button>
            {transactionsOpen && <div className="admin-transactions-submenu">{renderChildLinks(transactionItems)}</div>}
          </div>
        </div>}
      </div>

      <div className={`admin-horizontal-group ${subEntriesActive ? 'has-active' : ''}`}>
        <button className={`admin-horizontal-link${subEntriesActive ? ' active' : ''}`}
          onClick={() => setSubEntriesOpen(v => !v)} aria-expanded={subEntriesOpen}>
          <FolderTree size={17}/><span>Sub Entries</span>{subEntriesOpen ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}
        </button>
        {subEntriesOpen && <div className="admin-horizontal-dropdown admin-subentries-dropdown">{renderChildLinks(subEntryItems)}</div>}
      </div>

      <div className={`admin-horizontal-group ${resourcesActive ? 'has-active' : ''}`}>
        <NavLink to="/admin/resources" className={`admin-horizontal-link${resourcesActive ? ' active' : ''}`}>
          <Library size={17}/><span>Digital Resources</span>
        </NavLink>
      </div>
    </nav>

    <button className="admin-top-logout" onClick={handleLogout}><LogOut size={17}/><span>Logout</span></button>
  </div>;
}
