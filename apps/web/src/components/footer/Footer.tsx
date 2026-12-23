'use client';
import { useIdioma } from '@/i18n/Idioma';
/* Pie de Horizon UI. Adaptado de components/footer/Footer.tsx de
   Datacef/DATA-TRACK (9cfff89). */
const Footer = () => {
  const { tr } = useIdioma();
  return (
    <div className="flex w-full flex-col items-center justify-between px-1 pb-8 pt-3 lg:px-8 xl:flex-row">
      <p className="mb-4 text-center text-sm font-medium text-gray-600 sm:!mb-0 md:text-base">
        <span className="mb-4 text-center text-sm text-gray-600 sm:!mb-0 md:text-base">
          ©{new Date().getFullYear()} {tr("LaTeX Local · motor TeX Live en Docker, tus archivos en tu carpeta")}
        </span>
      </p>
    </div>
  );
};

export default Footer;
