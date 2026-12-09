
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "answer_withdrawals": {
                  Row: {
                    "published_answer_id": number,"withdrawn_at": string,"withdrawn_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "published_answer_id": number,"withdrawn_at"?: string,"withdrawn_by"?: string | null
                  }
                  Update: {
                    "published_answer_id"?: number,"withdrawn_at"?: string,"withdrawn_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "answer_withdrawals_published_answer_id_fkey"
      columns: ["published_answer_id"]
isOneToOne: true
      referencedRelation: "published_answers"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_lines": {
                  Row: {
                    "amount_cents": number,"category": Database["public"]['Enums']["expense_category"],"footnotes": (number)[],"id": number,"mp_id": string,"release_id": string,"reported_name": string,"reported_party": string,"source_row": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"category": Database["public"]['Enums']["expense_category"],"footnotes"?: (number)[],"id"?: never,"mp_id": string,"release_id": string,"reported_name": string,"reported_party": string,"source_row": number
                  }
                  Update: {
                    "amount_cents"?: number,"category"?: Database["public"]['Enums']["expense_category"],"footnotes"?: (number)[],"id"?: never,"mp_id"?: string,"release_id"?: string,"reported_name"?: string,"reported_party"?: string,"source_row"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_lines_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_lines_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_lines_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["mp_id"]
    },{
      foreignKeyName: "expense_lines_release_id_fkey"
      columns: ["release_id"]
isOneToOne: false
      referencedRelation: "release_parliaments"
      referencedColumns: ["release_id"]
    },{
      foreignKeyName: "expense_lines_release_id_fkey"
      columns: ["release_id"]
isOneToOne: false
      referencedRelation: "releases"
      referencedColumns: ["id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "expires_at": string,"id": string,"mp_id": string,"quarter_id": string,"reminded_at": string | null,"revoked_at": string | null,"sent_at": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "expires_at": string,"id"?: string,"mp_id": string,"quarter_id": string,"reminded_at"?: string | null,"revoked_at"?: string | null,"sent_at"?: string | null,"token_hash": string
                  }
                  Update: {
                    "expires_at"?: string,"id"?: string,"mp_id"?: string,"quarter_id"?: string,"reminded_at"?: string | null,"revoked_at"?: string | null,"sent_at"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["mp_id"]
    },{
      foreignKeyName: "invitations_quarter_id_fkey"
      columns: ["quarter_id"]
isOneToOne: false
      referencedRelation: "quarters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_quarter_id_fkey"
      columns: ["quarter_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["quarter_id"]
    }
                  ]
                },"mp_identifiers": {
                  Row: {
                    "created_at": string,"first_seen_release": string | null,"id": number,"kind": Database["public"]['Enums']["mp_identifier_kind"],"mp_id": string,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"first_seen_release"?: string | null,"id"?: never,"kind": Database["public"]['Enums']["mp_identifier_kind"],"mp_id": string,"value": string
                  }
                  Update: {
                    "created_at"?: string,"first_seen_release"?: string | null,"id"?: never,"kind"?: Database["public"]['Enums']["mp_identifier_kind"],"mp_id"?: string,"value"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mp_identifiers_first_seen_release_fkey"
      columns: ["first_seen_release"]
isOneToOne: false
      referencedRelation: "release_parliaments"
      referencedColumns: ["release_id"]
    },{
      foreignKeyName: "mp_identifiers_first_seen_release_fkey"
      columns: ["first_seen_release"]
isOneToOne: false
      referencedRelation: "releases"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mp_identifiers_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mp_identifiers_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mp_identifiers_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["mp_id"]
    }
                  ]
                },"mp_terms": {
                  Row: {
                    "election_method": string | null,"electorate": string | null,"ended_on": string | null,"flagged_at": string | null,"flagged_reason": string | null,"id": number,"manual_override": boolean,"mp_id": string,"override_note": string | null,"parliament_no": number,"party": string | null,"reason_for_leaving": string | null,"source": Database["public"]['Enums']["record_source"],"started_on": string,"status": Database["public"]['Enums']["term_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "election_method"?: string | null,"electorate"?: string | null,"ended_on"?: string | null,"flagged_at"?: string | null,"flagged_reason"?: string | null,"id"?: never,"manual_override"?: boolean,"mp_id": string,"override_note"?: string | null,"parliament_no": number,"party"?: string | null,"reason_for_leaving"?: string | null,"source"?: Database["public"]['Enums']["record_source"],"started_on": string,"status"?: Database["public"]['Enums']["term_status"],"updated_at"?: string
                  }
                  Update: {
                    "election_method"?: string | null,"electorate"?: string | null,"ended_on"?: string | null,"flagged_at"?: string | null,"flagged_reason"?: string | null,"id"?: never,"manual_override"?: boolean,"mp_id"?: string,"override_note"?: string | null,"parliament_no"?: number,"party"?: string | null,"reason_for_leaving"?: string | null,"source"?: Database["public"]['Enums']["record_source"],"started_on"?: string,"status"?: Database["public"]['Enums']["term_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mp_terms_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mp_terms_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mp_terms_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["mp_id"]
    }
                  ]
                },"mps": {
                  Row: {
                    "created_at": string,"electorate": string | null,"full_name": string,"id": string,"manual_override": boolean,"member_id": string | null,"official_email": string | null,"override_note": string | null,"party": string | null,"photo_permission": string | null,"photo_source_url": string | null,"profile_url": string | null,"slug": string,"source": Database["public"]['Enums']["record_source"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"electorate"?: string | null,"full_name": string,"id"?: string,"manual_override"?: boolean,"member_id"?: string | null,"official_email"?: string | null,"override_note"?: string | null,"party"?: string | null,"photo_permission"?: string | null,"photo_source_url"?: string | null,"profile_url"?: string | null,"slug": string,"source"?: Database["public"]['Enums']["record_source"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"electorate"?: string | null,"full_name"?: string,"id"?: string,"manual_override"?: boolean,"member_id"?: string | null,"official_email"?: string | null,"override_note"?: string | null,"party"?: string | null,"photo_permission"?: string | null,"photo_source_url"?: string | null,"profile_url"?: string | null,"slug"?: string,"source"?: Database["public"]['Enums']["record_source"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"office_members": {
                  Row: {
                    "created_at": string,"mp_id": string,"revoked_at": string | null,"role": Database["public"]['Enums']["office_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"mp_id": string,"revoked_at"?: string | null,"role": Database["public"]['Enums']["office_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"mp_id"?: string,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["office_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "office_members_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "office_members_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "office_members_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["mp_id"]
    }
                  ]
                },"published_answers": {
                  Row: {
                    "answers": NonNullable<Json>,"answers_sha256": string,"id": number,"is_late": boolean,"mp_id": string,"published_at": string,"quarter_id": string,"question_set_version": number,"submitted_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "answers": NonNullable<Json>,"answers_sha256": string,"id"?: never,"is_late"?: boolean,"mp_id": string,"published_at"?: string,"quarter_id": string,"question_set_version": number,"submitted_at": string,"version"?: number
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"answers_sha256"?: string,"id"?: never,"is_late"?: boolean,"mp_id"?: string,"published_at"?: string,"quarter_id"?: string,"question_set_version"?: number,"submitted_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "published_answers_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "published_answers_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "published_answers_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["mp_id"]
    },{
      foreignKeyName: "published_answers_quarter_id_fkey"
      columns: ["quarter_id"]
isOneToOne: false
      referencedRelation: "quarters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "published_answers_quarter_id_fkey"
      columns: ["quarter_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["quarter_id"]
    },{
      foreignKeyName: "published_answers_question_set_version_fkey"
      columns: ["question_set_version"]
isOneToOne: false
      referencedRelation: "question_sets"
      referencedColumns: ["version"]
    }
                  ]
                },"quarters": {
                  Row: {
                    "cutoff_at": string | null,"id": string,"invited_at": string | null,"is_final": boolean,"question_set_version": number,"release_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cutoff_at"?: string | null,"id": string,"invited_at"?: string | null,"is_final"?: boolean,"question_set_version": number,"release_id"?: string | null
                  }
                  Update: {
                    "cutoff_at"?: string | null,"id"?: string,"invited_at"?: string | null,"is_final"?: boolean,"question_set_version"?: number,"release_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "quarters_question_set_version_fkey"
      columns: ["question_set_version"]
isOneToOne: false
      referencedRelation: "question_sets"
      referencedColumns: ["version"]
    },{
      foreignKeyName: "quarters_release_id_fkey"
      columns: ["release_id"]
isOneToOne: false
      referencedRelation: "release_parliaments"
      referencedColumns: ["release_id"]
    },{
      foreignKeyName: "quarters_release_id_fkey"
      columns: ["release_id"]
isOneToOne: false
      referencedRelation: "releases"
      referencedColumns: ["id"]
    }
                  ]
                },"question_sets": {
                  Row: {
                    "created_at": string,"questions": NonNullable<Json>,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"questions": NonNullable<Json>,"version": number
                  }
                  Update: {
                    "created_at"?: string,"questions"?: NonNullable<Json>,"version"?: number
                  }
                  Relationships: [
                    
                  ]
                },"record_changes": {
                  Row: {
                    "action": string,"changed_at": string,"changed_by": string,"id": number,"new_row": Json | null,"old_row": NonNullable<Json>,"row_id": string,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"changed_at"?: string,"changed_by"?: string,"id"?: never,"new_row"?: Json | null,"old_row": NonNullable<Json>,"row_id": string,"table_name": string
                  }
                  Update: {
                    "action"?: string,"changed_at"?: string,"changed_by"?: string,"id"?: never,"new_row"?: Json | null,"old_row"?: NonNullable<Json>,"row_id"?: string,"table_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"releases": {
                  Row: {
                    "footnotes": NonNullable<Json>,"id": string,"imported_at": string,"pdf_sha256": string | null,"pdf_url": string | null,"period_end": string,"period_start": string,"published_at": string | null,"supersedes": string | null,"version": number,"xlsx_sha256": string,"xlsx_url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "footnotes"?: NonNullable<Json>,"id"?: string,"imported_at"?: string,"pdf_sha256"?: string | null,"pdf_url"?: string | null,"period_end": string,"period_start": string,"published_at"?: string | null,"supersedes"?: string | null,"version"?: number,"xlsx_sha256": string,"xlsx_url": string
                  }
                  Update: {
                    "footnotes"?: NonNullable<Json>,"id"?: string,"imported_at"?: string,"pdf_sha256"?: string | null,"pdf_url"?: string | null,"period_end"?: string,"period_start"?: string,"published_at"?: string | null,"supersedes"?: string | null,"version"?: number,"xlsx_sha256"?: string,"xlsx_url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "releases_supersedes_fkey"
      columns: ["supersedes"]
isOneToOne: false
      referencedRelation: "release_parliaments"
      referencedColumns: ["release_id"]
    },{
      foreignKeyName: "releases_supersedes_fkey"
      columns: ["supersedes"]
isOneToOne: false
      referencedRelation: "releases"
      referencedColumns: ["id"]
    }
                  ]
                },"site_settings": {
                  Row: {
                    "id": boolean,"show_mp_photos": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: boolean,"show_mp_photos"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "id"?: boolean,"show_mp_photos"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"source_checks": {
                  Row: {
                    "changed": boolean,"checked_at": string,"fingerprint": string | null,"id": number,"notified": boolean,"ok": boolean,"source": string,"summary": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "changed"?: boolean,"checked_at"?: string,"fingerprint"?: string | null,"id"?: never,"notified"?: boolean,"ok": boolean,"source": string,"summary"?: NonNullable<Json>
                  }
                  Update: {
                    "changed"?: boolean,"checked_at"?: string,"fingerprint"?: string | null,"id"?: never,"notified"?: boolean,"ok"?: boolean,"source"?: string,"summary"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"submissions": {
                  Row: {
                    "answers": NonNullable<Json>,"id": string,"mp_id": string,"quarter_id": string,"question_set_version": number,"status": Database["public"]['Enums']["submission_status"],"submitted_at": string | null,"submitted_by": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"id"?: string,"mp_id": string,"quarter_id": string,"question_set_version": number,"status"?: Database["public"]['Enums']["submission_status"],"submitted_at"?: string | null,"submitted_by"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"id"?: string,"mp_id"?: string,"quarter_id"?: string,"question_set_version"?: number,"status"?: Database["public"]['Enums']["submission_status"],"submitted_at"?: string | null,"submitted_by"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "submissions_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "submissions_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "submissions_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["mp_id"]
    },{
      foreignKeyName: "submissions_quarter_id_fkey"
      columns: ["quarter_id"]
isOneToOne: false
      referencedRelation: "quarters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "submissions_quarter_id_fkey"
      columns: ["quarter_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["quarter_id"]
    },{
      foreignKeyName: "submissions_question_set_version_fkey"
      columns: ["question_set_version"]
isOneToOne: false
      referencedRelation: "question_sets"
      referencedColumns: ["version"]
    }
                  ]
                }
          }
          Views: {
            "expense_line_parliaments": {
                  Row: {
                    "expense_line_id": number,"mp_id": string,"parliaments": (number)[] | null,"release_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "expense_lines_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_lines_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_lines_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["mp_id"]
    },{
      foreignKeyName: "expense_lines_release_id_fkey"
      columns: ["release_id"]
isOneToOne: false
      referencedRelation: "release_parliaments"
      referencedColumns: ["release_id"]
    },{
      foreignKeyName: "expense_lines_release_id_fkey"
      columns: ["release_id"]
isOneToOne: false
      referencedRelation: "releases"
      referencedColumns: ["id"]
    }
                  ]
                },"mp_terms_effective": {
                  Row: {
                    "effective_end": string | null,"election_method": string | null,"electorate": string | null,"ended_on": string | null,"flagged_at": string | null,"flagged_reason": string | null,"id": number,"manual_override": boolean,"mp_id": string,"override_note": string | null,"parliament_no": number,"party": string | null,"reason_for_leaving": string | null,"source": Database["public"]['Enums']["record_source"],"started_on": string,"status": Database["public"]['Enums']["term_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                           "effective_end"?: never,"election_method"?: string | null,"electorate"?: string | null,"ended_on"?: string | null,"flagged_at"?: string | null,"flagged_reason"?: string | null,"id"?: number | null,"manual_override"?: boolean | null,"mp_id"?: string | null,"override_note"?: string | null,"parliament_no"?: number | null,"party"?: string | null,"reason_for_leaving"?: string | null,"source"?: Database["public"]['Enums']["record_source"] | null,"started_on"?: string | null,"status"?: Database["public"]['Enums']["term_status"] | null,"updated_at"?: string | null
                         }
                        Update: {
                           "effective_end"?: never,"election_method"?: string | null,"electorate"?: string | null,"ended_on"?: string | null,"flagged_at"?: string | null,"flagged_reason"?: string | null,"id"?: number | null,"manual_override"?: boolean | null,"mp_id"?: string | null,"override_note"?: string | null,"parliament_no"?: number | null,"party"?: string | null,"reason_for_leaving"?: string | null,"source"?: Database["public"]['Enums']["record_source"] | null,"started_on"?: string | null,"status"?: Database["public"]['Enums']["term_status"] | null,"updated_at"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "mp_terms_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mp_terms_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "mps_public"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mp_terms_mp_id_fkey"
      columns: ["mp_id"]
isOneToOne: false
      referencedRelation: "response_status"
      referencedColumns: ["mp_id"]
    }
                  ]
                },"mps_public": {
                  Row: {
                    "electorate": string | null,"full_name": string,"id": string,"party": string | null,"photo_url": string | null,"profile_url": string | null,"slug": string,"source": Database["public"]['Enums']["record_source"]
                  }
                  ComputedFields: never
                  Insert: {
                           "electorate"?: string | null,"full_name"?: string | null,"id"?: string | null,"party"?: string | null,"photo_url"?: never,"profile_url"?: string | null,"slug"?: string | null,"source"?: Database["public"]['Enums']["record_source"] | null
                         }
                        Update: {
                           "electorate"?: string | null,"full_name"?: string | null,"id"?: string | null,"party"?: string | null,"photo_url"?: never,"profile_url"?: string | null,"slug"?: string | null,"source"?: Database["public"]['Enums']["record_source"] | null
                         }
                        Relationships: [
                    
                  ]
                },"release_parliaments": {
                  Row: {
                    "parliaments": (number)[] | null,"release_id": string,"spans_election": boolean | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"response_status": {
                  Row: {
                    "mp_id": string,"quarter_id": string,"status": string | null,"submitted_at": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_mp_self":
{ Args: { "target_mp": string }; Returns: boolean
                           },
"is_office_member":
{ Args: { "target_mp": string }; Returns: boolean
                           }
          }
          Enums: {
            "expense_category": "accommodation_wellington"|"accommodation_other"|"travel_international"|"travel_domestic"|"vip_transport"|"inter_parliamentary","mp_identifier_kind": "name"|"cost_centre","office_role": "mp"|"staff","record_source": "member_terms"|"parliament_nz"|"release"|"manual","submission_status": "draft"|"submitted"|"declined","term_status": "elected"|"sworn_in"|"ended"|"flagged"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "expense_category": ["accommodation_wellington", "accommodation_other", "travel_international", "travel_domestic", "vip_transport", "inter_parliamentary"],"mp_identifier_kind": ["name", "cost_centre"],"office_role": ["mp", "staff"],"record_source": ["member_terms", "parliament_nz", "release", "manual"],"submission_status": ["draft", "submitted", "declined"],"term_status": ["elected", "sworn_in", "ended", "flagged"]
          }
        }
} as const
