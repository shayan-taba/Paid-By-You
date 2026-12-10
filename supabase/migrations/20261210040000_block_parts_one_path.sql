-- disclosure_block_parts pointed at both invitations and disclosure_blocks, so the API saw
-- two ways to join invitations to disclosure_blocks (directly, and through the parts table)
-- and refused to embed one in the other ("more than one relationship", PGRST201). The link to
-- disclosure_blocks already requires the invitation to exist, so the direct link to
-- invitations adds nothing. Dropped, leaving one path.
alter table public.disclosure_block_parts
  drop constraint disclosure_block_parts_invitation_id_fkey;
