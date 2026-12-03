-- Allow authenticated academy members to create their own groups.
-- A group's creator may add the initial membership list; channel admins and staff retain their existing powers.
DROP POLICY IF EXISTS "Staff can create channels" ON public.chat_channels;
CREATE POLICY "Staff and members can create groups"
ON public.chat_channels FOR INSERT TO authenticated
WITH CHECK (
  created_by = auth.uid()
  AND (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'teacher'::app_role)
    OR type = 'group'
  )
);

DROP POLICY IF EXISTS "Add members to channels" ON public.chat_members;
CREATE POLICY "Add members to channels"
ON public.chat_members FOR INSERT TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'teacher'::app_role)
  OR public.is_chat_channel_admin(channel_id, auth.uid())
  OR EXISTS (
    SELECT 1 FROM public.chat_channels c
    WHERE c.id = channel_id
      AND c.created_by = auth.uid()
      AND c.type = 'group'
  )
  OR (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.chat_channels c
      WHERE c.id = channel_id AND COALESCE(c.is_private, false) = false
    )
  )
);
