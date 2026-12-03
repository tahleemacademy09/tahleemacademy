-- Al-Majlis access hardening and durable per-user preferences.
DROP POLICY IF EXISTS "Add members to channels" ON public.chat_members;
CREATE POLICY "Add members to channels"
ON public.chat_members FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'teacher'::app_role)
  OR public.is_chat_channel_admin(channel_id, auth.uid())
  OR (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.chat_channels c
      WHERE c.id = channel_id AND COALESCE(c.is_private, false) = false
    )
  )
);

DROP POLICY IF EXISTS "Authenticated users can send messages" ON public.chat_messages;
CREATE POLICY "Authenticated users can send messages"
ON public.chat_messages FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND channel_id IS NOT NULL
  AND (
    EXISTS (
      SELECT 1 FROM public.chat_members m
      WHERE m.channel_id = chat_messages.channel_id AND m.user_id = auth.uid()
    )
    OR public.has_role(auth.uid(), 'admin'::app_role)
    OR (
      public.has_role(auth.uid(), 'teacher'::app_role)
      AND EXISTS (
        SELECT 1 FROM public.chat_channels c
        WHERE c.id = chat_messages.channel_id AND c.type NOT IN ('direct','dm')
      )
    )
  )
);

DROP POLICY IF EXISTS "authenticated_select" ON public.message_reactions;
CREATE POLICY "authenticated_select"
ON public.message_reactions FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.chat_messages cm
    JOIN public.chat_members m ON m.channel_id = cm.channel_id
    WHERE cm.id = message_reactions.message_id AND m.user_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "own_insert" ON public.message_reactions;
CREATE POLICY "own_insert"
ON public.message_reactions FOR INSERT TO authenticated
WITH CHECK (
  user_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.chat_messages cm
    JOIN public.chat_members m ON m.channel_id = cm.channel_id
    WHERE cm.id = message_reactions.message_id AND m.user_id = auth.uid()
  )
);

CREATE TABLE IF NOT EXISTS public.majlis_user_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  pinned_channels uuid[] NOT NULL DEFAULT '{}'::uuid[],
  muted_channels uuid[] NOT NULL DEFAULT '{}'::uuid[],
  archived_channels uuid[] NOT NULL DEFAULT '{}'::uuid[],
  starred_message_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.majlis_user_preferences ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own Majlis preferences" ON public.majlis_user_preferences;
CREATE POLICY "Users manage own Majlis preferences"
ON public.majlis_user_preferences FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.majlis_user_preferences TO authenticated;
