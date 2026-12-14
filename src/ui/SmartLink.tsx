import { AnchorHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';

const INTERNAL = /^\/(login|book|room|events|services|tour|bookings|profile|admin)(\?|$)/;

/** Pages that exist in this app navigate in place (the 3D room stays mounted); the rest are normal links. */
export function SmartLink({ href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  if (INTERNAL.test(href)) return <Link to={href} {...rest} />;
  return <a href={href} {...rest} />;
}
