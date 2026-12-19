'use client';

import React from 'react';
import { useCallback } from 'react';
import { usePathname } from 'next/navigation';

/* Enlaces del menú lateral. Adaptado de components/sidebar/components/Links.tsx
   de Datacef/DATA-TRACK (9cfff89), sin roles: aquí hay un solo usuario. */
export interface Ruta {
  name: string;
  layout: string;
  path: string;
  icon?: React.ReactNode;
}

export const SidebarLinks = (props: { routes: Ruta[] }) => {
  const pathname = usePathname();
  const { routes } = props;
  const activeRoute = useCallback(
    (routeName: string) => Boolean(pathname?.startsWith(routeName)),
    [pathname]
  );
  return (
    <>
      {routes.map((route, index) => (
        <React.Fragment key={index}>
          <a href={route.layout + '/' + route.path} className="block">
            <div className="relative mb-3 hover:cursor-pointer">
              <li className="my-[3px] flex cursor-pointer items-center px-8">
                <span
                  className={`${
                    activeRoute(route.layout + '/' + route.path)
                      ? 'font-bold text-brand-500 dark:text-white'
                      : 'font-medium text-gray-600 dark:text-white/70'
                  }`}
                >
                  {route.icon}
                </span>
                <p
                  className={`leading-1 ml-4 flex ${
                    activeRoute(route.layout + '/' + route.path)
                      ? 'font-bold text-navy-700 dark:text-white'
                      : 'font-medium text-gray-600 dark:text-white/70'
                  }`}
                >
                  {route.name}
                </p>
              </li>
              {activeRoute(route.layout + '/' + route.path) ? (
                <div className="absolute right-0 top-px h-9 w-1 rounded-lg bg-brand-500 dark:bg-brand-400" />
              ) : null}
            </div>
          </a>
        </React.Fragment>
      ))}
    </>
  );
};

export default SidebarLinks;
