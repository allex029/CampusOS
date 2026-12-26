import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth.api.js';
import { useAuth } from '../context/AuthContext.jsx';

export const profileKeys = {
  me: ['profile', 'me'],
};

export function useProfileQuery(options = {}) {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: profileKeys.me,
    queryFn: ({ signal }) => authApi.getMe(signal).then((res) => res.data),
    enabled: isAuthenticated,
    ...options,
  });
}

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient();
  const { updateProfileState } = useAuth();

  return useMutation({
    mutationFn: (payload) => authApi.updateMe(payload).then((res) => res.data),
    onSuccess: (updated) => {
      queryClient.setQueryData(profileKeys.me, updated);
      updateProfileState(updated);
      queryClient.invalidateQueries({ queryKey: ['attendance', 'summary'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
