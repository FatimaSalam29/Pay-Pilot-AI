import { type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

export async function middleware(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - pay/ (public invoice payment link)
     * - api/paypal/ (public/external payment hooks or orders)
     */
    '/((?!_next/static|_next/image|favicon.ico|pay/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
