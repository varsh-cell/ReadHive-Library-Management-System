import React from 'react';
import { Menu } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';

const Header = ({ title, subtitle, user, onMenuClick }) => {
  const navigate = useNavigate();
  const location = useLocation();

  const initials = user?.name
    ? user.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'FC';

  return (
    <header className="app-header">
      {/* Hamburger – mobile only */}
      <button
        className="mobile-menu-btn header-icon-btn lg:hidden"
        onClick={onMenuClick}
        aria-label="Open menu"
        style={{ marginRight: 12 }}
      >
        <Menu size={20} />
      </button>

      {/* Page Title */}
      <div className="header-page-info">
        {location.pathname === '/faculty/dashboard' ? (
          <img
            src="/college-logo.png"
            alt="Nadar Saraswathi College of Engineering and Technology"
            className="student-dashboard-college-header"
          />
        ) : (
          <>
            <h1 className="header-title">{title}</h1>
            {subtitle && <p className="header-subtitle">{subtitle}</p>}
          </>
        )}
      </div>

      {/* Right Controls */}
      <div className="header-controls">
        {/* User Avatar */}
        <div
          className="header-user"
          onClick={() => navigate('/faculty/profile')}
          style={{ cursor: 'pointer' }}
        >
          <div className="header-avatar">{initials}</div>

          <div className="header-user-info">
            <span className="header-user-name">
              {user?.name || 'Faculty'}
            </span>
            <span className="header-user-role">Faculty</span>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;