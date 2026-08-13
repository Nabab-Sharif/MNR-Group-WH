export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      activity_log: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          meta: Json | null
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          meta?: Json | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          meta?: Json | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      buyers: {
        Row: {
          created_at: string
          id: string
          is_deleted: boolean
          name: string
          unit_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_deleted?: boolean
          name: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_deleted?: boolean
          name?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "buyers_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
      carton_entries: {
        Row: {
          buyer_id: string
          challan: string | null
          created_at: string
          created_by: string | null
          entry_date: string
          entry_type: string
          id: string
          is_deleted: boolean
          po_no: string | null
          remarks: string | null
          si_no: string | null
          style: string | null
          updated_at: string
        }
        Insert: {
          buyer_id: string
          challan?: string | null
          created_at?: string
          created_by?: string | null
          entry_date?: string
          entry_type: string
          id?: string
          is_deleted?: boolean
          po_no?: string | null
          remarks?: string | null
          si_no?: string | null
          style?: string | null
          updated_at?: string
        }
        Update: {
          buyer_id?: string
          challan?: string | null
          created_at?: string
          created_by?: string | null
          entry_date?: string
          entry_type?: string
          id?: string
          is_deleted?: boolean
          po_no?: string | null
          remarks?: string | null
          si_no?: string | null
          style?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "carton_entries_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "buyers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carton_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carton_entries_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      carton_rows: {
        Row: {
          cartons: number
          created_at: string
          entry_id: string
          id: string
          location: string | null
          pcs_per_ctn: number
          rack: string | null
          remarks: string | null
          updated_at: string
        }
        Insert: {
          cartons?: number
          created_at?: string
          entry_id: string
          id?: string
          location?: string | null
          pcs_per_ctn?: number
          rack?: string | null
          remarks?: string | null
          updated_at?: string
        }
        Update: {
          cartons?: number
          created_at?: string
          entry_id?: string
          id?: string
          location?: string | null
          pcs_per_ctn?: number
          rack?: string | null
          remarks?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "carton_rows_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "carton_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          entry_id: string | null
          id: string
          is_read: boolean
          title: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          entry_id?: string | null
          id?: string
          is_read?: boolean
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          entry_id?: string | null
          id?: string
          is_read?: boolean
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "carton_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          created_at: string
          id: string
          is_deleted: boolean
          location: string | null
          name: string
          status: boolean
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_deleted?: boolean
          location?: string | null
          name: string
          status?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_deleted?: boolean
          location?: string | null
          name?: string
          status?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      user_buyers: {
        Row: {
          buyer_id: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          buyer_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          buyer_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_buyers_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "buyers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_buyers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_buyers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          access_id: string
          created_at: string
          destination: string | null
          id: string
          is_active: boolean
          is_deleted: boolean
          last_login_at: string | null
          last_login_browser: string | null
          last_login_device: string | null
          last_login_os: string | null
          name: string
          perm_add: boolean
          perm_add_buyer: boolean
          perm_clear_notifications: boolean
          perm_delete: boolean
          perm_delete_history: boolean
          perm_edit: boolean
          perm_excel: boolean
          perm_issue: boolean
          perm_print: boolean
          perm_undo_return: boolean
          phone: string | null
          role: string
          unit_id: string | null
          updated_at: string
        }
        Insert: {
          access_id: string
          created_at?: string
          destination?: string | null
          id?: string
          is_active?: boolean
          is_deleted?: boolean
          last_login_at?: string | null
          last_login_browser?: string | null
          last_login_device?: string | null
          last_login_os?: string | null
          name: string
          perm_add?: boolean
          perm_add_buyer?: boolean
          perm_clear_notifications?: boolean
          perm_delete?: boolean
          perm_delete_history?: boolean
          perm_edit?: boolean
          perm_excel?: boolean
          perm_issue?: boolean
          perm_print?: boolean
          perm_undo_return?: boolean
          phone?: string | null
          role?: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          access_id?: string
          created_at?: string
          destination?: string | null
          id?: string
          is_active?: boolean
          is_deleted?: boolean
          last_login_at?: string | null
          last_login_browser?: string | null
          last_login_device?: string | null
          last_login_os?: string | null
          name?: string
          perm_add?: boolean
          perm_add_buyer?: boolean
          perm_clear_notifications?: boolean
          perm_delete?: boolean
          perm_delete_history?: boolean
          perm_edit?: boolean
          perm_excel?: boolean
          perm_issue?: boolean
          perm_print?: boolean
          perm_undo_return?: boolean
          phone?: string | null
          role?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "users_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      users_directory: {
        Row: {
          created_at: string | null
          id: string | null
          is_active: boolean | null
          is_deleted: boolean | null
          name: string | null
          perm_add: boolean | null
          perm_add_buyer: boolean | null
          perm_clear_notifications: boolean | null
          perm_delete: boolean | null
          perm_delete_history: boolean | null
          perm_edit: boolean | null
          perm_excel: boolean | null
          perm_issue: boolean | null
          perm_print: boolean | null
          role: string | null
          unit_id: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string | null
          is_active?: boolean | null
          is_deleted?: boolean | null
          name?: string | null
          perm_add?: boolean | null
          perm_add_buyer?: boolean | null
          perm_clear_notifications?: boolean | null
          perm_delete?: boolean | null
          perm_delete_history?: boolean | null
          perm_edit?: boolean | null
          perm_excel?: boolean | null
          perm_issue?: boolean | null
          perm_print?: boolean | null
          role?: string | null
          unit_id?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string | null
          is_active?: boolean | null
          is_deleted?: boolean | null
          name?: string | null
          perm_add?: boolean | null
          perm_add_buyer?: boolean | null
          perm_clear_notifications?: boolean | null
          perm_delete?: boolean | null
          perm_delete_history?: boolean | null
          perm_edit?: boolean | null
          perm_excel?: boolean | null
          perm_issue?: boolean | null
          perm_print?: boolean | null
          role?: string | null
          unit_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "users_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
