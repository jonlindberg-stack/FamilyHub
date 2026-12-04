export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

type TableShape<Row, Insert, Update> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      families: TableShape<
        { id: string; name: string; created_at: string },
        { id?: string; name: string; created_at?: string },
        { id?: string; name?: string; created_at?: string }
      >
      profiles: TableShape<
        { id: string; display_name: string; created_at: string },
        { id: string; display_name: string; created_at?: string },
        { id?: string; display_name?: string; created_at?: string }
      >
      user_weather_preferences: TableShape<
        { user_id: string; latitude: number; longitude: number; location_label: string },
        { user_id: string; latitude: number; longitude: number; location_label: string },
        { latitude?: number; longitude?: number; location_label?: string }
      >
      family_members: TableShape<
        { id: string; family_id: string; user_id: string | null; display_name: string; role: 'admin' | 'member' | 'child'; created_at: string; birth_month: number | null; birth_year: number | null },
        { id?: string; family_id: string; user_id?: string | null; display_name: string; role: 'admin' | 'member' | 'child'; created_at?: string; birth_month?: number | null; birth_year?: number | null },
        { id?: string; family_id?: string; user_id?: string | null; display_name?: string; role?: 'admin' | 'member' | 'child'; created_at?: string; birth_month?: number | null; birth_year?: number | null }
      >
      family_invitations: TableShape<
        { id: string; family_id: string; invited_by: string | null; invited_email: string | null; token_hash: string; expires_at: string; status: 'pending' | 'accepted' | 'revoked'; accepted_by: string | null; accepted_at: string | null; revoked_at: string | null; created_at: string },
        { id?: string; family_id: string; invited_by?: string | null; invited_email?: string | null; token_hash: string; expires_at: string; status?: 'pending' | 'accepted' | 'revoked'; accepted_by?: string | null; accepted_at?: string | null; revoked_at?: string | null; created_at?: string },
        { id?: string; family_id?: string; invited_by?: string | null; invited_email?: string | null; token_hash?: string; expires_at?: string; status?: 'pending' | 'accepted' | 'revoked'; accepted_by?: string | null; accepted_at?: string | null; revoked_at?: string | null; created_at?: string }
      >
      grocery_lists: TableShape<
        { id: string; family_id: string; name: string; created_at: string },
        { id?: string; family_id: string; name: string; created_at?: string },
        { id?: string; family_id?: string; name?: string; created_at?: string }
      >
      grocery_items: TableShape<
        { id: string; list_id: string; name: string; quantity: string | null; is_completed: boolean; added_by: string | null; created_at: string; deleted_at: string | null },
        { id?: string; list_id: string; name: string; quantity?: string | null; is_completed?: boolean; added_by?: string | null; created_at?: string; deleted_at?: string | null },
        { id?: string; list_id?: string; name?: string; quantity?: string | null; is_completed?: boolean; added_by?: string | null; created_at?: string; deleted_at?: string | null }
      >
      grocery_item_history: TableShape<
        { id: string; family_id: string; grocery_item_id: string | null; event_type: 'added' | 'purchased'; product_name: string; quantity: string | null; occurred_at: string },
        { id?: string; family_id: string; grocery_item_id?: string | null; event_type: 'added' | 'purchased'; product_name: string; quantity?: string | null; occurred_at?: string },
        { id?: string; family_id?: string; grocery_item_id?: string | null; event_type?: 'added' | 'purchased'; product_name?: string; quantity?: string | null; occurred_at?: string }
      >
      grocery_forecast_dismissals: TableShape<
        { id: string; family_id: string; product_name: string; normalized_product_key: string; dismissed_after_purchase_at: string },
        { id?: string; family_id: string; product_name: string; normalized_product_key?: never; dismissed_after_purchase_at: string },
        { id?: string; family_id?: string; product_name?: string; normalized_product_key?: never; dismissed_after_purchase_at?: string }
      >
    }
    Views: Record<string, never>
    Functions: {
      create_family: { Args: { family_name: string }; Returns: string }
      create_household_member: { Args: { p_family_id: string; p_display_name: string; p_role: string; p_birth_month?: number | null; p_birth_year?: number | null }; Returns: string }
      update_household_member: { Args: { p_member_id: string; p_display_name: string; p_role: string; p_birth_month?: number | null; p_birth_year?: number | null }; Returns: undefined }
      remove_household_member: { Args: { p_member_id: string }; Returns: undefined }
      create_family_invitation: { Args: { p_family_id: string; p_invited_email?: string | null }; Returns: { invitation_id: string; invitation_token: string; expires_at: string }[] }
      list_family_invitations: { Args: { p_family_id: string }; Returns: { invitation_id: string; invited_email: string | null; status: string; expires_at: string; created_at: string; accepted_at: string | null }[] }
      revoke_family_invitation: { Args: { p_invitation_id: string }; Returns: undefined }
      preview_family_invitation: { Args: { invitation_token: string }; Returns: { family_name: string; expires_at: string }[] }
      accept_family_invitation: { Args: { invitation_token?: string | null; p_invitation_id?: string | null }; Returns: { family_id: string; family_name: string; member_id: string }[] }
      upsert_grocery_forecast_dismissal: { Args: { p_family_id: string; p_product_name: string; p_dismissed_after_purchase_at: string }; Returns: Database['public']['Tables']['grocery_forecast_dismissals']['Row'][] }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
