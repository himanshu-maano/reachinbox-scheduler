import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { User } from '../types/email';
export function useAuth() {
  return useQuery<User | null>({
    queryKey: ['me'],
    queryFn: async () => (await api.get('/auth/me')).data,
    retry: false,
  });
}
