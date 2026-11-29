import AuthStateButton from "components/AuthStateButton.tsx";

type HeaderProps = {
  active?: string;
  userEmail?: string;
  csrfToken: string;
};

export function Header({ active, userEmail, csrfToken }: HeaderProps) {
  const menus = [
    { name: "Home", href: "/" },
  ];

  return (
    <header class="bg-white border-b border-gray-200">
      <div class="max-w-screen-md mx-auto py-4 px-4 flex flex-col sm:flex-row sm:items-center gap-4">
        <div class="flex items-center flex-1">
          <a
            href="/"
            class="inline-flex items-center gap-2 text-2xl font-bold text-gray-900 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <img src="/logo.svg" alt="" width="32" height="32" />
            <span>Time Since</span>
          </a>
        </div>
        <nav aria-label="Primary">
          <ul class="flex items-center gap-6">
            {menus.map((menu) => (
              <li key={menu.href}>
                <a
                  href={menu.href}
                  aria-current={menu.href === active ? "page" : undefined}
                  class={`text-gray-700 hover:text-gray-950 py-1 border-gray-800 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    menu.href === active ? "font-bold border-b-2" : ""
                  }`}
                >
                  {menu.name}
                </a>
              </li>
            ))}
            <li>
              <AuthStateButton
                signedIn={Boolean(userEmail)}
                csrfToken={csrfToken}
              />
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}

export default Header;
