import { NavLink, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">◉ Uptime Sentinel</Link>
        <nav>
          <NavLink to="/" end>Monitors</NavLink>
          <NavLink to="/incidents">Incidents</NavLink>
        </nav>
        <div className="user">
          <span className="muted">{user.name}</span>
          <button className="btn ghost" onClick={logout}>Log out</button>
        </div>
      </header>
      <main className="container">{children}</main>
    </>
  );
}
