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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ai_call_audit: {
        Row: {
          confidence: number | null
          created_at: string
          error_message: string | null
          estimated_cost_usd: number | null
          id: string
          input_tokens: number | null
          job_type: string
          key_source: string | null
          latency_ms: number | null
          meta: NonNullable<Json>
          model_used: string
          output_tokens: number | null
          prompt_version: string | null
          provider: string
          source_hash: string | null
          status: string
          target_id: string | null
          target_type: string | null
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          created_at?: string
          error_message?: string | null
          estimated_cost_usd?: number | null
          id?: string
          input_tokens?: number | null
          job_type: string
          key_source?: string | null
          latency_ms?: number | null
          meta?: NonNullable<Json>
          model_used: string
          output_tokens?: number | null
          prompt_version?: string | null
          provider?: string
          source_hash?: string | null
          status?: string
          target_id?: string | null
          target_type?: string | null
        }
        Update: {
          confidence?: number | null
          created_at?: string
          error_message?: string | null
          estimated_cost_usd?: number | null
          id?: string
          input_tokens?: number | null
          job_type?: string
          key_source?: string | null
          latency_ms?: number | null
          meta?: NonNullable<Json>
          model_used?: string
          output_tokens?: number | null
          prompt_version?: string | null
          provider?: string
          source_hash?: string | null
          status?: string
          target_id?: string | null
          target_type?: string | null
        }
        Relationships: []
      }
      ai_enrichment_jobs: {
        Row: {
          attempts: number
          completed_at: string | null
          cost_usd: number | null
          created_at: string
          id: string
          input_hash: string
          input_tokens: number | null
          kind: string
          last_error: string | null
          locked_until: string | null
          model: string | null
          output_tokens: number | null
          priority: number
          result: Json | null
          started_at: string | null
          status: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          completed_at?: string | null
          cost_usd?: number | null
          created_at?: string
          id?: string
          input_hash: string
          input_tokens?: number | null
          kind: string
          last_error?: string | null
          locked_until?: string | null
          model?: string | null
          output_tokens?: number | null
          priority?: number
          result?: Json | null
          started_at?: string | null
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          attempts?: number
          completed_at?: string | null
          cost_usd?: number | null
          created_at?: string
          id?: string
          input_hash?: string
          input_tokens?: number | null
          kind?: string
          last_error?: string | null
          locked_until?: string | null
          model?: string | null
          output_tokens?: number | null
          priority?: number
          result?: Json | null
          started_at?: string | null
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      ai_runs: {
        Row: {
          cost_usd: number
          created_at: string
          id: string
          meta: Json | null
          model: string | null
          runner: string
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number
          created_at?: string
          id?: string
          meta?: Json | null
          model?: string | null
          runner: string
        }
        Update: {
          cost_usd?: number
          created_at?: string
          id?: string
          meta?: Json | null
          model?: string | null
          runner?: string
        }
        Relationships: []
      }
      ai_spend_daily: {
        Row: {
          by_kind: NonNullable<Json>
          calls: number
          day: string
          spend_usd: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          by_kind?: NonNullable<Json>
          calls?: number
          day: string
          spend_usd?: number
          updated_at?: string
        }
        Update: {
          by_kind?: NonNullable<Json>
          calls?: number
          day?: string
          spend_usd?: number
          updated_at?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      audio_source_repair_audit: {
        Row: {
          action: string
          after_apple_url: string | null
          after_audio_health_status: string | null
          after_audio_url: string | null
          after_episode_url: string | null
          after_spotify_url: string | null
          after_youtube_url: string | null
          batch_id: string
          before_apple_url: string | null
          before_audio_health_status: string | null
          before_audio_url: string | null
          before_episode_url: string | null
          before_spotify_url: string | null
          before_youtube_url: string | null
          created_at: string
          episode_id: string
          id: string
          match_evidence: NonNullable<Json>
          match_method: string | null
          podcast_id: string
          reverted_at: string | null
          reverted_by: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          after_apple_url?: string | null
          after_audio_health_status?: string | null
          after_audio_url?: string | null
          after_episode_url?: string | null
          after_spotify_url?: string | null
          after_youtube_url?: string | null
          batch_id: string
          before_apple_url?: string | null
          before_audio_health_status?: string | null
          before_audio_url?: string | null
          before_episode_url?: string | null
          before_spotify_url?: string | null
          before_youtube_url?: string | null
          created_at?: string
          episode_id: string
          id?: string
          match_evidence?: NonNullable<Json>
          match_method?: string | null
          podcast_id: string
          reverted_at?: string | null
          reverted_by?: string | null
        }
        Update: {
          action?: string
          after_apple_url?: string | null
          after_audio_health_status?: string | null
          after_audio_url?: string | null
          after_episode_url?: string | null
          after_spotify_url?: string | null
          after_youtube_url?: string | null
          batch_id?: string
          before_apple_url?: string | null
          before_audio_health_status?: string | null
          before_audio_url?: string | null
          before_episode_url?: string | null
          before_spotify_url?: string | null
          before_youtube_url?: string | null
          created_at?: string
          episode_id?: string
          id?: string
          match_evidence?: NonNullable<Json>
          match_method?: string | null
          podcast_id?: string
          reverted_at?: string | null
          reverted_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audio_source_repair_audit_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audio_source_repair_audit_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "audio_source_repair_audit_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "audio_source_repair_audit_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "audio_source_repair_audit_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      audio_source_repair_queue: {
        Row: {
          attempts: number
          created_at: string
          episode_id: string
          error_event_count: number
          error_session_count: number
          first_error_at: string
          last_error_at: string
          last_error_meta: Json | null
          last_probe_detail: Json | null
          last_probe_status: number | null
          last_probe_verdict: string | null
          lease_expires_at: string | null
          lease_owner: string | null
          next_attempt_at: string
          observed_audio_url: string | null
          podcast_id: string
          previous_status: string | null
          priority: number
          requires_rss_match: boolean
          resolution_note: string | null
          resolved_at: string | null
          status: string
          trigger_source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          episode_id: string
          error_event_count?: number
          error_session_count?: number
          first_error_at?: string
          last_error_at?: string
          last_error_meta?: Json | null
          last_probe_detail?: Json | null
          last_probe_status?: number | null
          last_probe_verdict?: string | null
          lease_expires_at?: string | null
          lease_owner?: string | null
          next_attempt_at?: string
          observed_audio_url?: string | null
          podcast_id: string
          previous_status?: string | null
          priority?: number
          requires_rss_match?: boolean
          resolution_note?: string | null
          resolved_at?: string | null
          status?: string
          trigger_source?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          episode_id?: string
          error_event_count?: number
          error_session_count?: number
          first_error_at?: string
          last_error_at?: string
          last_error_meta?: Json | null
          last_probe_detail?: Json | null
          last_probe_status?: number | null
          last_probe_verdict?: string | null
          lease_expires_at?: string | null
          lease_owner?: string | null
          next_attempt_at?: string
          observed_audio_url?: string | null
          podcast_id?: string
          previous_status?: string | null
          priority?: number
          requires_rss_match?: boolean
          resolution_note?: string | null
          resolved_at?: string | null
          status?: string
          trigger_source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "audio_source_repair_queue_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audio_source_repair_queue_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "audio_source_repair_queue_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "audio_source_repair_queue_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "audio_source_repair_queue_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "audio_source_repair_queue_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "audio_source_repair_queue_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "audio_source_repair_queue_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audio_source_repair_queue_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "audio_source_repair_queue_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "audio_source_repair_queue_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      award_topic_fixture_audit: {
        Row: {
          action_key: string
          after_topics: string[] | null
          before_topics: string[] | null
          created_at: string
          episode_id: string
          id: number
          map_hash: string | null
          reason_code: string
          review_after: Json | null
          run_id: string
          source_hash: string
          source_url: string | null
          topic_id: string | null
          undone_at: string | null
        }
        ComputedFields: never
        Insert: {
          action_key: string
          after_topics?: string[] | null
          before_topics?: string[] | null
          created_at?: string
          episode_id: string
          id?: number
          map_hash?: string | null
          reason_code: string
          review_after?: Json | null
          run_id: string
          source_hash: string
          source_url?: string | null
          topic_id?: string | null
          undone_at?: string | null
        }
        Update: {
          action_key?: string
          after_topics?: string[] | null
          before_topics?: string[] | null
          created_at?: string
          episode_id?: string
          id?: number
          map_hash?: string | null
          reason_code?: string
          review_after?: Json | null
          run_id?: string
          source_hash?: string
          source_url?: string | null
          topic_id?: string | null
          undone_at?: string | null
        }
        Relationships: []
      }
      beta_feedback: {
        Row: {
          created_at: string
          email: string | null
          handled: boolean
          id: string
          message: string
          page_url: string | null
          search_query: string | null
          user_agent: string | null
          user_id: string | null
          viewport: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          handled?: boolean
          id?: string
          message: string
          page_url?: string | null
          search_query?: string | null
          user_agent?: string | null
          user_id?: string | null
          viewport?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          handled?: boolean
          id?: string
          message?: string
          page_url?: string | null
          search_query?: string | null
          user_agent?: string | null
          user_id?: string | null
          viewport?: string | null
        }
        Relationships: []
      }
      bible_reading_plan: {
        Row: {
          created_at: string
          day: number
          period_en: string
          period_hu: string
          readings: string[]
          readings_display: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: number
          period_en: string
          period_hu: string
          readings: string[]
          readings_display: string
        }
        Update: {
          created_at?: string
          day?: number
          period_en?: string
          period_hu?: string
          readings?: string[]
          readings_display?: string
        }
        Relationships: []
      }
      canonical_alias_backfill_log: {
        Row: {
          action: string
          canonical_name: string
          canonical_slug: string
          current_name: string
          current_slug: string | null
          entity_id: string
          entity_kind: string
          id: string
          note: string | null
          run_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          canonical_name: string
          canonical_slug: string
          current_name: string
          current_slug?: string | null
          entity_id: string
          entity_kind: string
          id?: string
          note?: string | null
          run_at?: string
        }
        Update: {
          action?: string
          canonical_name?: string
          canonical_slug?: string
          current_name?: string
          current_slug?: string | null
          entity_id?: string
          entity_kind?: string
          id?: string
          note?: string | null
          run_at?: string
        }
        Relationships: []
      }
      canonical_entity_aliases: {
        Row: {
          alias: string
          canonical_name: string
          canonical_slug: string
          created_at: string
          entity_kind: string
          id: string
          language: string
          normalized_alias: string
          notes: string | null
          source: string
          status: string
          updated_at: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          alias: string
          canonical_name: string
          canonical_slug: string
          created_at?: string
          entity_kind: string
          id?: string
          language?: string
          normalized_alias: string
          notes?: string | null
          source?: string
          status?: string
          updated_at?: string
          weight?: number
        }
        Update: {
          alias?: string
          canonical_name?: string
          canonical_slug?: string
          created_at?: string
          entity_kind?: string
          id?: string
          language?: string
          normalized_alias?: string
          notes?: string | null
          source?: string
          status?: string
          updated_at?: string
          weight?: number
        }
        Relationships: []
      }
      categories: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          min_evidence_score: number
          name: string
          negative_hints: string[]
          positive_hints: string[]
          seo_description: string | null
          seo_title: string | null
          seo_updated_at: string | null
          slug: string
          sort_order: number
          taxonomy_keys: string[]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          min_evidence_score?: number
          name: string
          negative_hints?: string[]
          positive_hints?: string[]
          seo_description?: string | null
          seo_title?: string | null
          seo_updated_at?: string | null
          slug: string
          sort_order?: number
          taxonomy_keys?: string[]
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          min_evidence_score?: number
          name?: string
          negative_hints?: string[]
          positive_hints?: string[]
          seo_description?: string | null
          seo_title?: string | null
          seo_updated_at?: string | null
          slug?: string
          sort_order?: number
          taxonomy_keys?: string[]
        }
        Relationships: []
      }
      clean_text_astra_review_calls: {
        Row: {
          actual_usd: number | null
          created_at: string
          error: string | null
          id: string
          input_tokens: number | null
          item_count: number
          model: string
          output_tokens: number | null
          prompt_version: string
          reserved_usd: number
          settled_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          actual_usd?: number | null
          created_at?: string
          error?: string | null
          id?: string
          input_tokens?: number | null
          item_count: number
          model: string
          output_tokens?: number | null
          prompt_version: string
          reserved_usd: number
          settled_at?: string | null
          status?: string
        }
        Update: {
          actual_usd?: number | null
          created_at?: string
          error?: string | null
          id?: string
          input_tokens?: number | null
          item_count?: number
          model?: string
          output_tokens?: number | null
          prompt_version?: string
          reserved_usd?: number
          settled_at?: string | null
          status?: string
        }
        Relationships: []
      }
      clean_text_astra_reviews: {
        Row: {
          call_id: string | null
          confidence: number | null
          created_at: string
          episode_id: string
          error: string | null
          had_proposal: boolean
          id: string
          input_hash: string
          missing_facts: Json | null
          prompt_version: string
          queue_status: string | null
          reason: string | null
          recommendation: string | null
          repair_kind: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          call_id?: string | null
          confidence?: number | null
          created_at?: string
          episode_id: string
          error?: string | null
          had_proposal?: boolean
          id?: string
          input_hash: string
          missing_facts?: Json | null
          prompt_version: string
          queue_status?: string | null
          reason?: string | null
          recommendation?: string | null
          repair_kind?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          call_id?: string | null
          confidence?: number | null
          created_at?: string
          episode_id?: string
          error?: string | null
          had_proposal?: boolean
          id?: string
          input_hash?: string
          missing_facts?: Json | null
          prompt_version?: string
          queue_status?: string | null
          reason?: string | null
          recommendation?: string | null
          repair_kind?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "clean_text_astra_reviews_call_id_fkey"
            columns: ["call_id"]
            isOneToOne: false
            referencedRelation: "clean_text_astra_review_calls"
            referencedColumns: ["id"]
          },
        ]
      }
      clean_text_legacy_ai_reviews: {
        Row: {
          actual_usd: number | null
          created_at: string
          decision: Json | null
          episode_id: string
          error: string | null
          fingerprint: string
          id: string
          input_tokens: number | null
          model: string
          output_tokens: number | null
          prompt_version: string
          reserved_usd: number
          settled_at: string | null
          status: string
          validation: Json | null
        }
        ComputedFields: never
        Insert: {
          actual_usd?: number | null
          created_at?: string
          decision?: Json | null
          episode_id: string
          error?: string | null
          fingerprint: string
          id?: string
          input_tokens?: number | null
          model: string
          output_tokens?: number | null
          prompt_version: string
          reserved_usd: number
          settled_at?: string | null
          status?: string
          validation?: Json | null
        }
        Update: {
          actual_usd?: number | null
          created_at?: string
          decision?: Json | null
          episode_id?: string
          error?: string | null
          fingerprint?: string
          id?: string
          input_tokens?: number | null
          model?: string
          output_tokens?: number | null
          prompt_version?: string
          reserved_usd?: number
          settled_at?: string | null
          status?: string
          validation?: Json | null
        }
        Relationships: []
      }
      clean_text_legacy_resolutions: {
        Row: {
          batch_id: string | null
          created_at: string
          dropped_units: NonNullable<Json>
          episode_id: string
          evidence: NonNullable<Json>
          fingerprint: string
          outcome: string
          parts: NonNullable<Json>
          policy_version: string
          reasons: string[]
          rss_only_units: NonNullable<Json>
          status: string
          updated_at: string
          verdict: string | null
          write_kind: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          created_at?: string
          dropped_units?: NonNullable<Json>
          episode_id: string
          evidence?: NonNullable<Json>
          fingerprint: string
          outcome: string
          parts?: NonNullable<Json>
          policy_version: string
          reasons?: string[]
          rss_only_units?: NonNullable<Json>
          status: string
          updated_at?: string
          verdict?: string | null
          write_kind?: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          dropped_units?: NonNullable<Json>
          episode_id?: string
          evidence?: NonNullable<Json>
          fingerprint?: string
          outcome?: string
          parts?: NonNullable<Json>
          policy_version?: string
          reasons?: string[]
          rss_only_units?: NonNullable<Json>
          status?: string
          updated_at?: string
          verdict?: string | null
          write_kind?: string
        }
        Relationships: []
      }
      clean_text_repair_queue: {
        Row: {
          attempts: number
          enqueued_at: string
          episode_id: string
          last_batch_id: string | null
          last_reasons: string[]
          lease_owner: string | null
          lease_until: string | null
          max_attempts: number
          next_attempt_at: string
          outcome: string | null
          priority: number
          published_at: string | null
          repair_kind: string
          resolved_at: string | null
          source_fingerprint: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          enqueued_at?: string
          episode_id: string
          last_batch_id?: string | null
          last_reasons?: string[]
          lease_owner?: string | null
          lease_until?: string | null
          max_attempts?: number
          next_attempt_at?: string
          outcome?: string | null
          priority?: number
          published_at?: string | null
          repair_kind: string
          resolved_at?: string | null
          source_fingerprint: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          enqueued_at?: string
          episode_id?: string
          last_batch_id?: string | null
          last_reasons?: string[]
          lease_owner?: string | null
          lease_until?: string | null
          max_attempts?: number
          next_attempt_at?: string
          outcome?: string | null
          priority?: number
          published_at?: string | null
          repair_kind?: string
          resolved_at?: string | null
          source_fingerprint?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      ctr_snippet_optimizations: {
        Row: {
          clicks: number | null
          created_at: string
          ctr: number | null
          error_message: string | null
          id: string
          impressions: number | null
          model_used: string | null
          new_seo_description: string | null
          new_seo_title: string | null
          old_seo_description: string | null
          old_seo_title: string | null
          position: number | null
          status: string
          target_id: string | null
          target_type: string
          top_queries: Json | null
          url: string
          window_days: number | null
        }
        ComputedFields: never
        Insert: {
          clicks?: number | null
          created_at?: string
          ctr?: number | null
          error_message?: string | null
          id?: string
          impressions?: number | null
          model_used?: string | null
          new_seo_description?: string | null
          new_seo_title?: string | null
          old_seo_description?: string | null
          old_seo_title?: string | null
          position?: number | null
          status?: string
          target_id?: string | null
          target_type: string
          top_queries?: Json | null
          url: string
          window_days?: number | null
        }
        Update: {
          clicks?: number | null
          created_at?: string
          ctr?: number | null
          error_message?: string | null
          id?: string
          impressions?: number | null
          model_used?: string | null
          new_seo_description?: string | null
          new_seo_title?: string | null
          old_seo_description?: string | null
          old_seo_title?: string | null
          position?: number | null
          status?: string
          target_id?: string | null
          target_type?: string
          top_queries?: Json | null
          url?: string
          window_days?: number | null
        }
        Relationships: []
      }
      daily_brief_extras: {
        Row: {
          created_at: string
          date: string
          generated_at: string
          on_this_day: NonNullable<Json>
          quote: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          generated_at?: string
          on_this_day?: NonNullable<Json>
          quote?: Json | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          date?: string
          generated_at?: string
          on_this_day?: NonNullable<Json>
          quote?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      daily_trend_episodes: {
        Row: {
          created_at: string
          episode_id: string
          id: string
          match_source: string | null
          rank: number
          score: number | null
          trend_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id: string
          id?: string
          match_source?: string | null
          rank: number
          score?: number | null
          trend_id: string
        }
        Update: {
          created_at?: string
          episode_id?: string
          id?: string
          match_source?: string | null
          rank?: number
          score?: number | null
          trend_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_trend_episodes_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_trend_episodes_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "daily_trend_episodes_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "daily_trend_episodes_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "daily_trend_episodes_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "daily_trend_episodes_trend_id_fkey"
            columns: ["trend_id"]
            isOneToOne: false
            referencedRelation: "daily_trends"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_trends: {
        Row: {
          batch_id: string
          created_at: string
          fetched_at: string
          id: string
          is_active: boolean
          keyword: string
          normalized_keyword: string | null
          rank: number | null
          region: string
          related_queries: Json | null
          resolved_kind: string | null
          resolved_organization_id: string | null
          resolved_person_id: string | null
          source: string
          traffic: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          fetched_at?: string
          id?: string
          is_active?: boolean
          keyword: string
          normalized_keyword?: never
          rank?: number | null
          region?: string
          related_queries?: Json | null
          resolved_kind?: string | null
          resolved_organization_id?: string | null
          resolved_person_id?: string | null
          source?: string
          traffic?: string | null
        }
        Update: {
          batch_id?: string
          created_at?: string
          fetched_at?: string
          id?: string
          is_active?: boolean
          keyword?: string
          normalized_keyword?: never
          rank?: number | null
          region?: string
          related_queries?: Json | null
          resolved_kind?: string | null
          resolved_organization_id?: string | null
          resolved_person_id?: string | null
          source?: string
          traffic?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "daily_trends_resolved_organization_id_fkey"
            columns: ["resolved_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_trends_resolved_person_id_fkey"
            columns: ["resolved_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      discovery_queue: {
        Row: {
          author: string | null
          candidate_rank: number
          category: string | null
          created_at: string
          description: string | null
          episode_count: number | null
          id: string
          image_url: string | null
          import_attempts: number
          import_error: string | null
          import_status: string | null
          imported_at: string | null
          imported_podcast_id: string | null
          language: string | null
          last_episode_at: string | null
          last_import_attempt_at: string | null
          next_import_attempt_at: string | null
          pi_id: number | null
          rank_reason: NonNullable<Json>
          rss_url: string
          source: string | null
          status: string
          title: string
          updated_at: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          candidate_rank?: number
          category?: string | null
          created_at?: string
          description?: string | null
          episode_count?: number | null
          id?: string
          image_url?: string | null
          import_attempts?: number
          import_error?: string | null
          import_status?: string | null
          imported_at?: string | null
          imported_podcast_id?: string | null
          language?: string | null
          last_episode_at?: string | null
          last_import_attempt_at?: string | null
          next_import_attempt_at?: string | null
          pi_id?: number | null
          rank_reason?: NonNullable<Json>
          rss_url: string
          source?: string | null
          status?: string
          title: string
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          author?: string | null
          candidate_rank?: number
          category?: string | null
          created_at?: string
          description?: string | null
          episode_count?: number | null
          id?: string
          image_url?: string | null
          import_attempts?: number
          import_error?: string | null
          import_status?: string | null
          imported_at?: string | null
          imported_podcast_id?: string | null
          language?: string | null
          last_episode_at?: string | null
          last_import_attempt_at?: string | null
          next_import_attempt_at?: string | null
          pi_id?: number | null
          rank_reason?: NonNullable<Json>
          rss_url?: string
          source?: string | null
          status?: string
          title?: string
          updated_at?: string
          website_url?: string | null
        }
        Relationships: []
      }
      editorial_people_seed: {
        Row: {
          aliases: string[]
          canonical_name: string | null
          context_hints: string[]
          created_at: string
          evidence: NonNullable<Json>
          id: string
          last_run_at: string | null
          matched_person_id: string | null
          name: string
          notes: string | null
          priority_level: number
          slug: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          canonical_name?: string | null
          context_hints?: string[]
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          last_run_at?: string | null
          matched_person_id?: string | null
          name: string
          notes?: string | null
          priority_level?: number
          slug?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          aliases?: string[]
          canonical_name?: string | null
          context_hints?: string[]
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          last_run_at?: string | null
          matched_person_id?: string | null
          name?: string
          notes?: string | null
          priority_level?: number
          slug?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "editorial_people_seed_matched_person_id_fkey"
            columns: ["matched_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      editorial_posts: {
        Row: {
          ai_model: string | null
          approved_at: string | null
          approved_by: string | null
          card_image_urls: Json | null
          cover_image_url: string | null
          created_at: string
          created_by: string | null
          fb_caption: string | null
          generation_meta: Json | null
          id: string
          ig_caption: string | null
          intro: string | null
          items: NonNullable<Json>
          published_at: string | null
          status: string
          title: string | null
          trigger: string | null
          updated_at: string
          week_end: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          ai_model?: string | null
          approved_at?: string | null
          approved_by?: string | null
          card_image_urls?: Json | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          fb_caption?: string | null
          generation_meta?: Json | null
          id?: string
          ig_caption?: string | null
          intro?: string | null
          items?: NonNullable<Json>
          published_at?: string | null
          status?: string
          title?: string | null
          trigger?: string | null
          updated_at?: string
          week_end: string
          week_start: string
        }
        Update: {
          ai_model?: string | null
          approved_at?: string | null
          approved_by?: string | null
          card_image_urls?: Json | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          fb_caption?: string | null
          generation_meta?: Json | null
          id?: string
          ig_caption?: string | null
          intro?: string | null
          items?: NonNullable<Json>
          published_at?: string | null
          status?: string
          title?: string | null
          trigger?: string | null
          updated_at?: string
          week_end?: string
          week_start?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      entities: {
        Row: {
          created_at: string
          entity_type: string
          episode_count: number
          id: string
          is_indexable: boolean
          is_public: boolean
          metadata: NonNullable<Json>
          name: string
          normalized_name: string
          slug: string
          updated_at: string
          wikidata_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_type: string
          episode_count?: number
          id?: string
          is_indexable?: boolean
          is_public?: boolean
          metadata?: NonNullable<Json>
          name: string
          normalized_name: string
          slug: string
          updated_at?: string
          wikidata_id?: string | null
        }
        Update: {
          created_at?: string
          entity_type?: string
          episode_count?: number
          id?: string
          is_indexable?: boolean
          is_public?: boolean
          metadata?: NonNullable<Json>
          name?: string
          normalized_name?: string
          slug?: string
          updated_at?: string
          wikidata_id?: string | null
        }
        Relationships: []
      }
      entity_cleanup_backup_20260925: {
        Row: {
          action: string
          created_at: string
          entity_id: string
          entity_type: string
          id: number
          links: NonNullable<Json>
          row_data: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id: string
          entity_type: string
          id?: number
          links?: NonNullable<Json>
          row_data: NonNullable<Json>
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: number
          links?: NonNullable<Json>
          row_data?: NonNullable<Json>
        }
        Relationships: []
      }
      entity_description_drafts: {
        Row: {
          applied_at: string | null
          attempt: number
          confidence: number | null
          cost_usd: number | null
          created_at: string
          custom_id: string
          description_hu: string | null
          entity_id: string
          entity_kind: string
          evidence: Json | null
          id: string
          input_tokens: number | null
          job_id: string
          output_tokens: number | null
          prev_values: Json | null
          reject_reason: string | null
          rolled_back_at: string | null
          source: NonNullable<Json>
          source_hash: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          attempt?: number
          confidence?: number | null
          cost_usd?: number | null
          created_at?: string
          custom_id: string
          description_hu?: string | null
          entity_id: string
          entity_kind: string
          evidence?: Json | null
          id?: string
          input_tokens?: number | null
          job_id: string
          output_tokens?: number | null
          prev_values?: Json | null
          reject_reason?: string | null
          rolled_back_at?: string | null
          source: NonNullable<Json>
          source_hash: string
          status?: string
          updated_at?: string
        }
        Update: {
          applied_at?: string | null
          attempt?: number
          confidence?: number | null
          cost_usd?: number | null
          created_at?: string
          custom_id?: string
          description_hu?: string | null
          entity_id?: string
          entity_kind?: string
          evidence?: Json | null
          id?: string
          input_tokens?: number | null
          job_id?: string
          output_tokens?: number | null
          prev_values?: Json | null
          reject_reason?: string | null
          rolled_back_at?: string | null
          source?: NonNullable<Json>
          source_hash?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "entity_description_drafts_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "entity_description_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      entity_description_jobs: {
        Row: {
          actual_cost_usd: number | null
          completed_at: string | null
          created_at: string
          id: string
          ingested_at: string | null
          kind: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          meta: NonNullable<Json>
          model: string
          openai_batch_id: string | null
          openai_error_file_id: string | null
          openai_input_file_id: string | null
          openai_output_file_id: string | null
          prompt_version: string
          request_count: number
          reserved_cost_usd: number
          rolled_back_at: string | null
          status: string
          submitted_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_cost_usd?: number | null
          completed_at?: string | null
          created_at?: string
          id?: string
          ingested_at?: string | null
          kind: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          meta?: NonNullable<Json>
          model: string
          openai_batch_id?: string | null
          openai_error_file_id?: string | null
          openai_input_file_id?: string | null
          openai_output_file_id?: string | null
          prompt_version: string
          request_count?: number
          reserved_cost_usd?: number
          rolled_back_at?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
        }
        Update: {
          actual_cost_usd?: number | null
          completed_at?: string | null
          created_at?: string
          id?: string
          ingested_at?: string | null
          kind?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          meta?: NonNullable<Json>
          model?: string
          openai_batch_id?: string | null
          openai_error_file_id?: string | null
          openai_input_file_id?: string | null
          openai_output_file_id?: string | null
          prompt_version?: string
          request_count?: number
          reserved_cost_usd?: number
          rolled_back_at?: string | null
          status?: string
          submitted_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      entity_extraction_runs: {
        Row: {
          created_person_count: number
          error_message: string | null
          extracted_person_count: number
          finished_at: string | null
          id: string
          run_type: string
          scanned_episode_count: number
          started_at: string
          status: string
          updated_person_count: number
        }
        ComputedFields: never
        Insert: {
          created_person_count?: number
          error_message?: string | null
          extracted_person_count?: number
          finished_at?: string | null
          id?: string
          run_type?: string
          scanned_episode_count?: number
          started_at?: string
          status?: string
          updated_person_count?: number
        }
        Update: {
          created_person_count?: number
          error_message?: string | null
          extracted_person_count?: number
          finished_at?: string | null
          id?: string
          run_type?: string
          scanned_episode_count?: number
          started_at?: string
          status?: string
          updated_person_count?: number
        }
        Relationships: []
      }
      entity_profiles: {
        Row: {
          appearance_stats: NonNullable<Json>
          bio: string | null
          cost_usd: number | null
          display_name: string
          episode_ids: string[]
          episodes_summary: string | null
          featured_episode_ids: string[]
          generated_at: string
          kind: string
          model: string | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appearance_stats?: NonNullable<Json>
          bio?: string | null
          cost_usd?: number | null
          display_name: string
          episode_ids?: string[]
          episodes_summary?: string | null
          featured_episode_ids?: string[]
          generated_at?: string
          kind: string
          model?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          appearance_stats?: NonNullable<Json>
          bio?: string | null
          cost_usd?: number | null
          display_name?: string
          episode_ids?: string[]
          episodes_summary?: string | null
          featured_episode_ids?: string[]
          generated_at?: string
          kind?: string
          model?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      episode_ai_classifications: {
        Row: {
          classification_status: string
          confidence: number
          created_at: string
          episode_id: string
          false_positive_risks: string[]
          id: string
          model_version: string | null
          primary_category: string | null
          reason_hu: string | null
          rejected_topics: NonNullable<Json>
          reviewed_by: string
          secondary_categories: NonNullable<Json>
          source_hash: string
          taxonomy_version: string
          topics: NonNullable<Json>
          updated_at: string
          vector_evidence: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          classification_status?: string
          confidence?: number
          created_at?: string
          episode_id: string
          false_positive_risks?: string[]
          id?: string
          model_version?: string | null
          primary_category?: string | null
          reason_hu?: string | null
          rejected_topics?: NonNullable<Json>
          reviewed_by?: string
          secondary_categories?: NonNullable<Json>
          source_hash: string
          taxonomy_version?: string
          topics?: NonNullable<Json>
          updated_at?: string
          vector_evidence?: NonNullable<Json>
        }
        Update: {
          classification_status?: string
          confidence?: number
          created_at?: string
          episode_id?: string
          false_positive_risks?: string[]
          id?: string
          model_version?: string | null
          primary_category?: string | null
          reason_hu?: string | null
          rejected_topics?: NonNullable<Json>
          reviewed_by?: string
          secondary_categories?: NonNullable<Json>
          source_hash?: string
          taxonomy_version?: string
          topics?: NonNullable<Json>
          updated_at?: string
          vector_evidence?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "eac_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eac_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "eac_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "eac_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "eac_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_ai_summary_detail_repairs: {
        Row: {
          after_summary: string
          applied_at: string
          apply_result: string | null
          before_state: NonNullable<Json>
          before_summary: string
          episode_id: string
          id: number
          job_id: string | null
          undone_at: string | null
          used_hash: string
        }
        ComputedFields: never
        Insert: {
          after_summary: string
          applied_at?: string
          apply_result?: string | null
          before_state?: NonNullable<Json>
          before_summary: string
          episode_id: string
          id?: never
          job_id?: string | null
          undone_at?: string | null
          used_hash: string
        }
        Update: {
          after_summary?: string
          applied_at?: string
          apply_result?: string | null
          before_state?: NonNullable<Json>
          before_summary?: string
          episode_id?: string
          id?: never
          job_id?: string | null
          undone_at?: string | null
          used_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_ai_summary_detail_repairs_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_ai_summary_detail_repairs_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_ai_summary_detail_repairs_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_ai_summary_detail_repairs_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_ai_summary_detail_repairs_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_ai_summary_restore_backup: {
        Row: {
          after_summary: string
          apply_result: string | null
          before_state: Json | null
          before_summary: string
          episode_id: string
          job_id: string | null
          restored_at: string
          tier: string
          undone_at: string | null
        }
        ComputedFields: never
        Insert: {
          after_summary: string
          apply_result?: string | null
          before_state?: Json | null
          before_summary: string
          episode_id: string
          job_id?: string | null
          restored_at?: string
          tier: string
          undone_at?: string | null
        }
        Update: {
          after_summary?: string
          apply_result?: string | null
          before_state?: Json | null
          before_summary?: string
          episode_id?: string
          job_id?: string | null
          restored_at?: string
          tier?: string
          undone_at?: string | null
        }
        Relationships: []
      }
      episode_ai_summary_restore_failures: {
        Row: {
          attempts: number
          episode_id: string
          error: string | null
          first_failed_at: string
          job_id: string | null
          last_failed_at: string
          resolution: string | null
          resolved_at: string | null
          sqlstate: string | null
          transient: boolean
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          episode_id: string
          error?: string | null
          first_failed_at?: string
          job_id?: string | null
          last_failed_at?: string
          resolution?: string | null
          resolved_at?: string | null
          sqlstate?: string | null
          transient?: boolean
        }
        Update: {
          attempts?: number
          episode_id?: string
          error?: string | null
          first_failed_at?: string
          job_id?: string | null
          last_failed_at?: string
          resolution?: string | null
          resolved_at?: string | null
          sqlstate?: string | null
          transient?: boolean
        }
        Relationships: []
      }
      episode_answer_pilot: {
        Row: {
          baseline_all_sessions: number
          baseline_chatgpt_sessions: number
          baseline_window: string
          content_version: string
          episode_id: string
          frozen_at: string
          generated_at: string | null
          generation_cost_usd: number | null
          generation_status: string | null
          pair_id: number
          pilot_group: string
          stratum: string
        }
        ComputedFields: never
        Insert: {
          baseline_all_sessions?: number
          baseline_chatgpt_sessions?: number
          baseline_window?: string
          content_version?: string
          episode_id: string
          frozen_at?: string
          generated_at?: string | null
          generation_cost_usd?: number | null
          generation_status?: string | null
          pair_id: number
          pilot_group: string
          stratum: string
        }
        Update: {
          baseline_all_sessions?: number
          baseline_chatgpt_sessions?: number
          baseline_window?: string
          content_version?: string
          episode_id?: string
          frozen_at?: string
          generated_at?: string | null
          generation_cost_usd?: number | null
          generation_status?: string | null
          pair_id?: number
          pilot_group?: string
          stratum?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_answer_pilot_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_answer_pilot_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_answer_pilot_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_answer_pilot_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_answer_pilot_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_answers: {
        Row: {
          anchor: string
          answer: string
          content_version: string
          created_at: string
          end_sec: number | null
          episode_id: string
          excerpt: string
          excerpt_block_end: number
          excerpt_block_start: number
          id: string
          model: string
          position: number
          question: string
          sensitive_domain: string | null
          source_type: string
          speaker: string | null
          start_sec: number | null
          status: string
          timestamp_status: string
          transcript_id: string | null
          verification: NonNullable<Json>
          youtube_video_id: string | null
        }
        ComputedFields: never
        Insert: {
          anchor: string
          answer: string
          content_version?: string
          created_at?: string
          end_sec?: number | null
          episode_id: string
          excerpt: string
          excerpt_block_end: number
          excerpt_block_start: number
          id?: string
          model: string
          position: number
          question: string
          sensitive_domain?: string | null
          source_type: string
          speaker?: string | null
          start_sec?: number | null
          status: string
          timestamp_status: string
          transcript_id?: string | null
          verification?: NonNullable<Json>
          youtube_video_id?: string | null
        }
        Update: {
          anchor?: string
          answer?: string
          content_version?: string
          created_at?: string
          end_sec?: number | null
          episode_id?: string
          excerpt?: string
          excerpt_block_end?: number
          excerpt_block_start?: number
          id?: string
          model?: string
          position?: number
          question?: string
          sensitive_domain?: string | null
          source_type?: string
          speaker?: string | null
          start_sec?: number | null
          status?: string
          timestamp_status?: string
          transcript_id?: string | null
          verification?: NonNullable<Json>
          youtube_video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "episode_answers_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_answers_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_answers_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_answers_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_answers_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_article_candidates: {
        Row: {
          article_excerpt: string | null
          article_published_at: string | null
          article_text: string | null
          article_title: string
          article_url: string
          created_at: string
          episode_id: string
          evidence: NonNullable<Json>
          fetched_at: string
          id: string
          match_reasons: string[]
          match_score: number
          outlet: string
          podcast_id: string
          reviewed_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          article_excerpt?: string | null
          article_published_at?: string | null
          article_text?: string | null
          article_title: string
          article_url: string
          created_at?: string
          episode_id: string
          evidence?: NonNullable<Json>
          fetched_at?: string
          id?: string
          match_reasons?: string[]
          match_score?: number
          outlet: string
          podcast_id: string
          reviewed_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          article_excerpt?: string | null
          article_published_at?: string | null
          article_text?: string | null
          article_title?: string
          article_url?: string
          created_at?: string
          episode_id?: string
          evidence?: NonNullable<Json>
          fetched_at?: string
          id?: string
          match_reasons?: string[]
          match_score?: number
          outlet?: string
          podcast_id?: string
          reviewed_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_article_candidates_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_article_candidates_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_article_candidates_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_article_candidates_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_article_candidates_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_article_candidates_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_article_candidates_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_article_candidates_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_article_candidates_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_article_candidates_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_article_candidates_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      episode_best_source_spotify_queue: {
        Row: {
          enqueued_at: string
          episode_id: string
          rss_len: number | null
          sp_len: number | null
          spotify_meta_id: string | null
        }
        ComputedFields: never
        Insert: {
          enqueued_at?: string
          episode_id: string
          rss_len?: number | null
          sp_len?: number | null
          spotify_meta_id?: string | null
        }
        Update: {
          enqueued_at?: string
          episode_id?: string
          rss_len?: number | null
          sp_len?: number | null
          spotify_meta_id?: string | null
        }
        Relationships: []
      }
      episode_best_source_youtube_queue: {
        Row: {
          enqueued_at: string
          episode_id: string
          link_id: string | null
          rss_len: number | null
          yt_len: number | null
        }
        ComputedFields: never
        Insert: {
          enqueued_at?: string
          episode_id: string
          link_id?: string | null
          rss_len?: number | null
          yt_len?: number | null
        }
        Update: {
          enqueued_at?: string
          episode_id?: string
          link_id?: string | null
          rss_len?: number | null
          yt_len?: number | null
        }
        Relationships: []
      }
      episode_best_text_source: {
        Row: {
          cleaned_len: number
          cleaned_preview: string | null
          episode_id: string
          evidence: NonNullable<Json>
          podcast_id: string
          raw_len: number
          raw_text: string
          reclean_marked_at: string | null
          reclean_status: string | null
          selected_at: string
          source_confidence: number
          source_fingerprint: string | null
          source_reason: string[]
          source_ref_id: string | null
          source_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cleaned_len?: number
          cleaned_preview?: string | null
          episode_id: string
          evidence?: NonNullable<Json>
          podcast_id: string
          raw_len?: number
          raw_text: string
          reclean_marked_at?: string | null
          reclean_status?: string | null
          selected_at?: string
          source_confidence?: number
          source_fingerprint?: string | null
          source_reason?: string[]
          source_ref_id?: string | null
          source_type: string
          updated_at?: string
        }
        Update: {
          cleaned_len?: number
          cleaned_preview?: string | null
          episode_id?: string
          evidence?: NonNullable<Json>
          podcast_id?: string
          raw_len?: number
          raw_text?: string
          reclean_marked_at?: string | null
          reclean_status?: string | null
          selected_at?: string
          source_confidence?: number
          source_fingerprint?: string | null
          source_reason?: string[]
          source_ref_id?: string | null
          source_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_best_text_source_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_best_text_source_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_best_text_source_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_best_text_source_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_best_text_source_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_best_text_source_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_best_text_source_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_best_text_source_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_best_text_source_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_best_text_source_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_best_text_source_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      episode_canonical_mappings: {
        Row: {
          alias_episode_id: string
          alias_episode_slug: string
          alias_podcast_id: string
          alias_podcast_slug: string
          canonical_episode_id: string
          canonical_episode_slug: string
          canonical_podcast_id: string
          canonical_podcast_slug: string
          created_at: string
          match_method: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alias_episode_id: string
          alias_episode_slug: string
          alias_podcast_id: string
          alias_podcast_slug: string
          canonical_episode_id: string
          canonical_episode_slug: string
          canonical_podcast_id: string
          canonical_podcast_slug: string
          created_at?: string
          match_method: string
          status?: string
          updated_at?: string
        }
        Update: {
          alias_episode_id?: string
          alias_episode_slug?: string
          alias_podcast_id?: string
          alias_podcast_slug?: string
          canonical_episode_id?: string
          canonical_episode_slug?: string
          canonical_podcast_id?: string
          canonical_podcast_slug?: string
          created_at?: string
          match_method?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_canonical_mappings_alias_episode_id_fkey"
            columns: ["alias_episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_alias_episode_id_fkey"
            columns: ["alias_episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_alias_episode_id_fkey"
            columns: ["alias_episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_alias_episode_id_fkey"
            columns: ["alias_episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_alias_episode_id_fkey"
            columns: ["alias_episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_episode_id_fkey"
            columns: ["canonical_episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_episode_id_fkey"
            columns: ["canonical_episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_episode_id_fkey"
            columns: ["canonical_episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_episode_id_fkey"
            columns: ["canonical_episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_episode_id_fkey"
            columns: ["canonical_episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      episode_cards: {
        Row: {
          audio_url: string | null
          card_summary: string | null
          companies: string[] | null
          display_title: string | null
          episode_id: string
          image_url: string | null
          mentioned: string[] | null
          people: string[] | null
          podcast_id: string | null
          published_at: string | null
          slug: string | null
          tickers: string[] | null
          title: string | null
          topics: string[] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audio_url?: string | null
          card_summary?: string | null
          companies?: string[] | null
          display_title?: string | null
          episode_id: string
          image_url?: string | null
          mentioned?: string[] | null
          people?: string[] | null
          podcast_id?: string | null
          published_at?: string | null
          slug?: string | null
          tickers?: string[] | null
          title?: string | null
          topics?: string[] | null
          updated_at?: string
        }
        Update: {
          audio_url?: string | null
          card_summary?: string | null
          companies?: string[] | null
          display_title?: string | null
          episode_id?: string
          image_url?: string | null
          mentioned?: string[] | null
          people?: string[] | null
          podcast_id?: string | null
          published_at?: string | null
          slug?: string | null
          tickers?: string[] | null
          title?: string | null
          topics?: string[] | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_cards_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_cards_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_cards_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_cards_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_cards_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_cards_backfill_state: {
        Row: {
          done: boolean
          id: boolean
          last_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          done?: boolean
          id?: boolean
          last_id?: string | null
          updated_at?: string
        }
        Update: {
          done?: boolean
          id?: boolean
          last_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      episode_category_overrides: {
        Row: {
          category_slug: string
          confidence: number
          created_at: string
          episode_id: string
          id: string
          model_version: string | null
          reason_hu: string | null
          reviewed_at: string | null
          reviewed_by: string
          source_hash: string
          status: string
        }
        ComputedFields: never
        Insert: {
          category_slug: string
          confidence?: number
          created_at?: string
          episode_id: string
          id?: string
          model_version?: string | null
          reason_hu?: string | null
          reviewed_at?: string | null
          reviewed_by?: string
          source_hash: string
          status?: string
        }
        Update: {
          category_slug?: string
          confidence?: number
          created_at?: string
          episode_id?: string
          id?: string
          model_version?: string | null
          reason_hu?: string | null
          reviewed_at?: string | null
          reviewed_by?: string
          source_hash?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "eco_category_fk"
            columns: ["category_slug"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "eco_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eco_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "eco_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "eco_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "eco_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_chapters: {
        Row: {
          episode_id: string
          generated_at: string
          id: string
          idx: number
          start_sec: number
          summary: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          episode_id: string
          generated_at?: string
          id?: string
          idx: number
          start_sec: number
          summary?: string | null
          title: string
        }
        Update: {
          episode_id?: string
          generated_at?: string
          id?: string
          idx?: number
          start_sec?: number
          summary?: string | null
          title?: string
        }
        Relationships: []
      }
      episode_chunks: {
        Row: {
          char_end: number
          char_start: number
          chunk_count: number
          chunk_idx: number
          chunking_method: string
          content: string
          content_hash: string
          embedding: string
          episode_id: string
          model: string
          podcast_id: string
          segment_end_idx: number | null
          segment_start_idx: number | null
          source_transcript_model: string | null
          timestamp_end_seconds: number | null
          timestamp_start_seconds: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          char_end?: number
          char_start?: number
          chunk_count: number
          chunk_idx: number
          chunking_method?: string
          content: string
          content_hash: string
          embedding: string
          episode_id: string
          model: string
          podcast_id: string
          segment_end_idx?: number | null
          segment_start_idx?: number | null
          source_transcript_model?: string | null
          timestamp_end_seconds?: number | null
          timestamp_start_seconds?: number | null
          updated_at?: string
        }
        Update: {
          char_end?: number
          char_start?: number
          chunk_count?: number
          chunk_idx?: number
          chunking_method?: string
          content?: string
          content_hash?: string
          embedding?: string
          episode_id?: string
          model?: string
          podcast_id?: string
          segment_end_idx?: number | null
          segment_start_idx?: number | null
          source_transcript_model?: string | null
          timestamp_end_seconds?: number | null
          timestamp_start_seconds?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      episode_clean_text: {
        Row: {
          cleaned_text: string
          cleaner_method: string
          cost_usd: number | null
          created_at: string
          episode_id: string
          model: string | null
          quality_reasons: string[] | null
          quality_status: string | null
          quality_version: string | null
          removed_categories: string[]
          source_hash: string
          source_type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cleaned_text: string
          cleaner_method: string
          cost_usd?: number | null
          created_at?: string
          episode_id: string
          model?: string | null
          quality_reasons?: string[] | null
          quality_status?: string | null
          quality_version?: string | null
          removed_categories?: string[]
          source_hash: string
          source_type?: string | null
          updated_at?: string
        }
        Update: {
          cleaned_text?: string
          cleaner_method?: string
          cost_usd?: number | null
          created_at?: string
          episode_id?: string
          model?: string | null
          quality_reasons?: string[] | null
          quality_status?: string | null
          quality_version?: string | null
          removed_categories?: string[]
          source_hash?: string
          source_type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      episode_clean_text_candidates: {
        Row: {
          cleaned_text: string
          cleaner_method: string
          created_at: string
          episode_id: string
          promoted_at: string | null
          quality_reasons: string[]
          quality_score: number | null
          quality_status: string
          removed_categories: string[]
          source_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cleaned_text: string
          cleaner_method: string
          created_at?: string
          episode_id: string
          promoted_at?: string | null
          quality_reasons?: string[]
          quality_score?: number | null
          quality_status?: string
          removed_categories?: string[]
          source_hash: string
          updated_at?: string
        }
        Update: {
          cleaned_text?: string
          cleaner_method?: string
          created_at?: string
          episode_id?: string
          promoted_at?: string | null
          quality_reasons?: string[]
          quality_score?: number | null
          quality_status?: string
          removed_categories?: string[]
          source_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_clean_text_candidates_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_clean_text_candidates_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_clean_text_candidates_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_clean_text_candidates_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_clean_text_candidates_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_clean_text_quarantine: {
        Row: {
          attempts: number
          cleaner_method: string | null
          episode_id: string
          first_seen_at: string
          kept_prior: boolean
          last_seen_at: string
          raw_len: number | null
          reasons: string[]
          rescue_len: number | null
          resolved_at: string | null
          source_hash: string | null
          source_type: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          cleaner_method?: string | null
          episode_id: string
          first_seen_at?: string
          kept_prior?: boolean
          last_seen_at?: string
          raw_len?: number | null
          reasons?: string[]
          rescue_len?: number | null
          resolved_at?: string | null
          source_hash?: string | null
          source_type?: string | null
        }
        Update: {
          attempts?: number
          cleaner_method?: string | null
          episode_id?: string
          first_seen_at?: string
          kept_prior?: boolean
          last_seen_at?: string
          raw_len?: number | null
          reasons?: string[]
          rescue_len?: number | null
          resolved_at?: string | null
          source_hash?: string | null
          source_type?: string | null
        }
        Relationships: []
      }
      episode_clean_text_repair_backups: {
        Row: {
          applied_at: string
          batch_id: string
          downstream_invalidation: string
          episode_id: string
          id: number
          new_cleaned_sha256: string
          new_cleaner_method: string
          new_len: number
          new_source_hash: string
          old_clean_text_status: string | null
          old_row: Json | null
          reasons: string[]
          rollback_result: string | null
          rolled_back_at: string | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          batch_id: string
          downstream_invalidation?: string
          episode_id: string
          id?: number
          new_cleaned_sha256: string
          new_cleaner_method: string
          new_len: number
          new_source_hash: string
          old_clean_text_status?: string | null
          old_row?: Json | null
          reasons?: string[]
          rollback_result?: string | null
          rolled_back_at?: string | null
        }
        Update: {
          applied_at?: string
          batch_id?: string
          downstream_invalidation?: string
          episode_id?: string
          id?: number
          new_cleaned_sha256?: string
          new_cleaner_method?: string
          new_len?: number
          new_source_hash?: string
          old_clean_text_status?: string | null
          old_row?: Json | null
          reasons?: string[]
          rollback_result?: string | null
          rolled_back_at?: string | null
        }
        Relationships: []
      }
      episode_derivation_state: {
        Row: {
          baseline: string | null
          clean_change_count: number
          clean_changed_at: string | null
          clean_hash: string | null
          clean_method: string | null
          clean_source_type: string | null
          clean_usable: boolean
          created_at: string
          dispatch_attempts: number
          entity_at: string | null
          entity_block_reason: string | null
          entity_hash: string | null
          entity_status: string
          episode_id: string
          last_dispatched_at: string | null
          last_error: string | null
          person_review_block_reason: string | null
          person_review_status: string | null
          seo_at: string | null
          seo_block_reason: string | null
          seo_hash: string | null
          seo_status: string
          topic_at: string | null
          topic_block_reason: string | null
          topic_hash: string | null
          topic_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          baseline?: string | null
          clean_change_count?: number
          clean_changed_at?: string | null
          clean_hash?: string | null
          clean_method?: string | null
          clean_source_type?: string | null
          clean_usable?: boolean
          created_at?: string
          dispatch_attempts?: number
          entity_at?: string | null
          entity_block_reason?: string | null
          entity_hash?: string | null
          entity_status?: string
          episode_id: string
          last_dispatched_at?: string | null
          last_error?: string | null
          person_review_block_reason?: string | null
          person_review_status?: string | null
          seo_at?: string | null
          seo_block_reason?: string | null
          seo_hash?: string | null
          seo_status?: string
          topic_at?: string | null
          topic_block_reason?: string | null
          topic_hash?: string | null
          topic_status?: string
          updated_at?: string
        }
        Update: {
          baseline?: string | null
          clean_change_count?: number
          clean_changed_at?: string | null
          clean_hash?: string | null
          clean_method?: string | null
          clean_source_type?: string | null
          clean_usable?: boolean
          created_at?: string
          dispatch_attempts?: number
          entity_at?: string | null
          entity_block_reason?: string | null
          entity_hash?: string | null
          entity_status?: string
          episode_id?: string
          last_dispatched_at?: string | null
          last_error?: string | null
          person_review_block_reason?: string | null
          person_review_status?: string | null
          seo_at?: string | null
          seo_block_reason?: string | null
          seo_hash?: string | null
          seo_status?: string
          topic_at?: string | null
          topic_block_reason?: string | null
          topic_hash?: string | null
          topic_status?: string
          updated_at?: string
        }
        Relationships: []
      }
      episode_embedding_skips: {
        Row: {
          attempts: number
          episode_id: string
          next_attempt_at: string
          reason: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          episode_id: string
          next_attempt_at: string
          reason: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          episode_id?: string
          next_attempt_at?: string
          reason?: string
          updated_at?: string
        }
        Relationships: []
      }
      episode_embeddings: {
        Row: {
          content_checked_at: string | null
          content_hash: string
          embedding: string
          episode_id: string
          model: string
          podcast_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_checked_at?: string | null
          content_hash: string
          embedding: string
          episode_id: string
          model: string
          podcast_id: string
          updated_at?: string
        }
        Update: {
          content_checked_at?: string | null
          content_hash?: string
          embedding?: string
          episode_id?: string
          model?: string
          podcast_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      episode_enrichment_pilot_items: {
        Row: {
          applied_at: string | null
          apply_report: Json | null
          before_state: Json | null
          cost_usd: number
          created_at: string
          episode_id: string
          error: string | null
          fingerprint: string | null
          input: Json | null
          job_id: string | null
          ordinal: number
          result: Json | null
          source_pair_count: number
          status: string
          validation_errors: Json | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          apply_report?: Json | null
          before_state?: Json | null
          cost_usd?: number
          created_at?: string
          episode_id: string
          error?: string | null
          fingerprint?: string | null
          input?: Json | null
          job_id?: string | null
          ordinal: number
          result?: Json | null
          source_pair_count?: number
          status?: string
          validation_errors?: Json | null
        }
        Update: {
          applied_at?: string | null
          apply_report?: Json | null
          before_state?: Json | null
          cost_usd?: number
          created_at?: string
          episode_id?: string
          error?: string | null
          fingerprint?: string | null
          input?: Json | null
          job_id?: string | null
          ordinal?: number
          result?: Json | null
          source_pair_count?: number
          status?: string
          validation_errors?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "episode_enrichment_pilot_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_enrichment_pilot_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_enrichment_pilot_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_enrichment_pilot_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_enrichment_pilot_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_enrichment_pilot_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "episode_enrichment_pilot_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      episode_enrichment_pilot_jobs: {
        Row: {
          actual_cost_usd: number
          created_at: string
          id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          model: string
          openai_batch_id: string | null
          openai_input_file_id: string | null
          request_count: number
          reserved_cost_usd: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_cost_usd?: number
          created_at?: string
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          model?: string
          openai_batch_id?: string | null
          openai_input_file_id?: string | null
          request_count?: number
          reserved_cost_usd?: number
          status?: string
          updated_at?: string
        }
        Update: {
          actual_cost_usd?: number
          created_at?: string
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          model?: string
          openai_batch_id?: string | null
          openai_input_file_id?: string | null
          request_count?: number
          reserved_cost_usd?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      episode_extracted_topics: {
        Row: {
          confidence: number | null
          created_at: string
          episode_id: string
          extractor_version: number
          id: string
          kind: string | null
          model: string
          normalized_label: string
          rationale: string | null
          raw_label: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          created_at?: string
          episode_id: string
          extractor_version?: number
          id?: string
          kind?: string | null
          model: string
          normalized_label: string
          rationale?: string | null
          raw_label: string
        }
        Update: {
          confidence?: number | null
          created_at?: string
          episode_id?: string
          extractor_version?: number
          id?: string
          kind?: string | null
          model?: string
          normalized_label?: string
          rationale?: string | null
          raw_label?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_extracted_topics_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_extracted_topics_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_extracted_topics_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_extracted_topics_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_extracted_topics_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_image_audit: {
        Row: {
          checked_at: string
          checks: NonNullable<Json>
          episode_id: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          checks?: NonNullable<Json>
          episode_id: string
        }
        Update: {
          checked_at?: string
          checks?: NonNullable<Json>
          episode_id?: string
        }
        Relationships: []
      }
      episode_ingest_exclusions: {
        Row: {
          asset_id: string | null
          created_at: string
          guid: string | null
          id: string
          old_slug: string | null
          podcast_id: string
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          created_at?: string
          guid?: string | null
          id?: string
          old_slug?: string | null
          podcast_id: string
        }
        Update: {
          asset_id?: string | null
          created_at?: string
          guid?: string | null
          id?: string
          old_slug?: string | null
          podcast_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_ingest_exclusions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_ingest_exclusions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_ingest_exclusions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_ingest_exclusions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_ingest_exclusions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_ingest_exclusions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      episode_organization_map: {
        Row: {
          confidence: number
          created_at: string
          episode_id: string
          id: string
          organization_id: string
          podcast_id: string | null
          role: string
          source: string
          source_evidence: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          episode_id: string
          id?: string
          organization_id: string
          podcast_id?: string | null
          role?: string
          source?: string
          source_evidence?: NonNullable<Json>
        }
        Update: {
          confidence?: number
          created_at?: string
          episode_id?: string
          id?: string
          organization_id?: string
          podcast_id?: string | null
          role?: string
          source?: string
          source_evidence?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "episode_organization_map_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      episode_podcast_reassignments: {
        Row: {
          applied_at: string
          before_state: NonNullable<Json>
          episode_id: string
          episode_slug: string
          from_podcast_id: string
          from_podcast_slug: string
          group_key: string
          reverted_at: string | null
          status: string
          to_podcast_id: string
          to_podcast_slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          before_state?: NonNullable<Json>
          episode_id: string
          episode_slug: string
          from_podcast_id: string
          from_podcast_slug: string
          group_key: string
          reverted_at?: string | null
          status?: string
          to_podcast_id: string
          to_podcast_slug: string
          updated_at?: string
        }
        Update: {
          applied_at?: string
          before_state?: NonNullable<Json>
          episode_id?: string
          episode_slug?: string
          from_podcast_id?: string
          from_podcast_slug?: string
          group_key?: string
          reverted_at?: string | null
          status?: string
          to_podcast_id?: string
          to_podcast_slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_podcast_reassignments_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_from_podcast_id_fkey"
            columns: ["from_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_from_podcast_id_fkey"
            columns: ["from_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_from_podcast_id_fkey"
            columns: ["from_podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_from_podcast_id_fkey"
            columns: ["from_podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_from_podcast_id_fkey"
            columns: ["from_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_from_podcast_id_fkey"
            columns: ["from_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_to_podcast_id_fkey"
            columns: ["to_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_to_podcast_id_fkey"
            columns: ["to_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_to_podcast_id_fkey"
            columns: ["to_podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_to_podcast_id_fkey"
            columns: ["to_podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_to_podcast_id_fkey"
            columns: ["to_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episode_podcast_reassignments_to_podcast_id_fkey"
            columns: ["to_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      episode_public_page_evidence: {
        Row: {
          attempts: number
          content_hash: string | null
          created_at: string
          episode_id: string
          error: string | null
          fetched_at: string
          http_status: number | null
          page_description: string | null
          page_title: string | null
          status: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          content_hash?: string | null
          created_at?: string
          episode_id: string
          error?: string | null
          fetched_at?: string
          http_status?: number | null
          page_description?: string | null
          page_title?: string | null
          status: string
          updated_at?: string
          url: string
        }
        Update: {
          attempts?: number
          content_hash?: string | null
          created_at?: string
          episode_id?: string
          error?: string | null
          fetched_at?: string
          http_status?: number | null
          page_description?: string | null
          page_title?: string | null
          status?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_public_page_evidence_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_public_page_evidence_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_public_page_evidence_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_public_page_evidence_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_public_page_evidence_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_recent_half_v1: {
        Row: {
          embedding: unknown
          episode_id: string
        }
        ComputedFields: never
        Insert: {
          embedding: unknown
          episode_id: string
        }
        Update: {
          embedding?: unknown
          episode_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_recent_half_v1_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episode_embeddings"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_recent_lex_v1: {
        Row: {
          episode_id: string
          lexemes: unknown
          published_at: string
        }
        ComputedFields: never
        Insert: {
          episode_id: string
          lexemes?: unknown
          published_at: string
        }
        Update: {
          episode_id?: string
          lexemes?: unknown
          published_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_recent_lex_v1_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_recent_lex_v1_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_recent_lex_v1_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_recent_lex_v1_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_recent_lex_v1_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_source_change_queue: {
        Row: {
          attempts: number
          available_at: string
          change_seq: number
          enqueued_at: string
          episode_id: string
          first_enqueued_at: string
          last_error: string | null
          lease_token: string | null
          leased_until: string | null
          priority: number
          reason: string
          source: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          available_at?: string
          change_seq?: number
          enqueued_at?: string
          episode_id: string
          first_enqueued_at?: string
          last_error?: string | null
          lease_token?: string | null
          leased_until?: string | null
          priority?: number
          reason: string
          source?: string
          status?: string
        }
        Update: {
          attempts?: number
          available_at?: string
          change_seq?: number
          enqueued_at?: string
          episode_id?: string
          first_enqueued_at?: string
          last_error?: string | null
          lease_token?: string | null
          leased_until?: string | null
          priority?: number
          reason?: string
          source?: string
          status?: string
        }
        Relationships: []
      }
      episode_spotify_meta: {
        Row: {
          audio_preview_url: string | null
          created_at: string
          duration_ms: number | null
          episode_id: string
          id: string
          is_playable: boolean | null
          last_synced_at: string
          match_confidence: number | null
          match_method: string | null
          podcast_id: string
          raw: Json | null
          release_date: string | null
          release_date_precision: string | null
          restrictions: Json | null
          spotify_description: string | null
          spotify_episode_id: string
          spotify_explicit: boolean | null
          spotify_html_description: string | null
          spotify_image_url_300: string | null
          spotify_image_url_64: string | null
          spotify_image_url_640: string | null
          spotify_language: string | null
          spotify_languages: string[] | null
          spotify_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audio_preview_url?: string | null
          created_at?: string
          duration_ms?: number | null
          episode_id: string
          id?: string
          is_playable?: boolean | null
          last_synced_at?: string
          match_confidence?: number | null
          match_method?: string | null
          podcast_id: string
          raw?: Json | null
          release_date?: string | null
          release_date_precision?: string | null
          restrictions?: Json | null
          spotify_description?: string | null
          spotify_episode_id: string
          spotify_explicit?: boolean | null
          spotify_html_description?: string | null
          spotify_image_url_300?: string | null
          spotify_image_url_64?: string | null
          spotify_image_url_640?: string | null
          spotify_language?: string | null
          spotify_languages?: string[] | null
          spotify_url?: string | null
          updated_at?: string
        }
        Update: {
          audio_preview_url?: string | null
          created_at?: string
          duration_ms?: number | null
          episode_id?: string
          id?: string
          is_playable?: boolean | null
          last_synced_at?: string
          match_confidence?: number | null
          match_method?: string | null
          podcast_id?: string
          raw?: Json | null
          release_date?: string | null
          release_date_precision?: string | null
          restrictions?: Json | null
          spotify_description?: string | null
          spotify_episode_id?: string
          spotify_explicit?: boolean | null
          spotify_html_description?: string | null
          spotify_image_url_300?: string | null
          spotify_image_url_64?: string | null
          spotify_image_url_640?: string | null
          spotify_language?: string | null
          spotify_languages?: string[] | null
          spotify_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      episode_topic_cluster_map: {
        Row: {
          cluster_id: string
          confidence: number
          created_at: string
          episode_id: string
          source_label: string | null
        }
        ComputedFields: never
        Insert: {
          cluster_id: string
          confidence?: number
          created_at?: string
          episode_id: string
          source_label?: string | null
        }
        Update: {
          cluster_id?: string
          confidence?: number
          created_at?: string
          episode_id?: string
          source_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "episode_topic_cluster_map_cluster_id_fkey"
            columns: ["cluster_id"]
            isOneToOne: false
            referencedRelation: "topic_clusters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_topic_cluster_map_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_topic_cluster_map_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_topic_cluster_map_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_topic_cluster_map_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_topic_cluster_map_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      episode_topic_label_stats: {
        Row: {
          mentions: number
          normalized_label: string
          refreshed_at: string
          sample_label: string
        }
        ComputedFields: never
        Insert: {
          mentions?: number
          normalized_label: string
          refreshed_at?: string
          sample_label: string
        }
        Update: {
          mentions?: number
          normalized_label?: string
          refreshed_at?: string
          sample_label?: string
        }
        Relationships: []
      }
      episode_topic_map: {
        Row: {
          confidence: number
          created_at: string
          episode_id: string
          source: string | null
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          episode_id: string
          source?: string | null
          topic_id: string
        }
        Update: {
          confidence?: number
          created_at?: string
          episode_id?: string
          source?: string | null
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "episode_topic_map_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_topic_map_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_topic_map_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_topic_map_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_topic_map_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_topic_map_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_topic_map_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "v_canonical_topic_aliases"
            referencedColumns: ["topic_id"]
          },
        ]
      }
      episode_topic_relevance_reviews: {
        Row: {
          candidate_source: string
          confidence: number
          created_at: string
          episode_id: string
          id: string
          model_version: string | null
          reason_hu: string | null
          reviewed_at: string | null
          reviewed_by: string
          source_hash: string
          status: string
          suggested_topic_ids: string[]
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          candidate_source: string
          confidence?: number
          created_at?: string
          episode_id: string
          id?: string
          model_version?: string | null
          reason_hu?: string | null
          reviewed_at?: string | null
          reviewed_by?: string
          source_hash: string
          status?: string
          suggested_topic_ids?: string[]
          topic_id: string
        }
        Update: {
          candidate_source?: string
          confidence?: number
          created_at?: string
          episode_id?: string
          id?: string
          model_version?: string | null
          reason_hu?: string | null
          reviewed_at?: string | null
          reviewed_by?: string
          source_hash?: string
          status?: string
          suggested_topic_ids?: string[]
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "etrr_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "etrr_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "etrr_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "etrr_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "etrr_episode_fk"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "etrr_topic_fk"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "etrr_topic_fk"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "v_canonical_topic_aliases"
            referencedColumns: ["topic_id"]
          },
        ]
      }
      episode_topic_slug_backfill_state: {
        Row: {
          done: boolean
          id: boolean
          last_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          done?: boolean
          id?: boolean
          last_id?: string | null
          updated_at?: string
        }
        Update: {
          done?: boolean
          id?: boolean
          last_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      episode_topic_slug_map: {
        Row: {
          confidence: number | null
          episode_id: string
          published_at: string | null
          slug: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          episode_id: string
          published_at?: string | null
          slug: string
        }
        Update: {
          confidence?: number | null
          episode_id?: string
          published_at?: string | null
          slug?: string
        }
        Relationships: []
      }
      episode_transcript_lexical_chunks: {
        Row: {
          char_end: number
          char_start: number
          chunk_idx: number
          episode_id: string
          indexed_at: string
          rights_status: string
          source_class: string
          transcript_content_hash: string
          transcript_id: string
          tsv: unknown
        }
        ComputedFields: never
        Insert: {
          char_end: number
          char_start: number
          chunk_idx: number
          episode_id: string
          indexed_at?: string
          rights_status: string
          source_class: string
          transcript_content_hash: string
          transcript_id: string
          tsv: unknown
        }
        Update: {
          char_end?: number
          char_start?: number
          chunk_idx?: number
          episode_id?: string
          indexed_at?: string
          rights_status?: string
          source_class?: string
          transcript_content_hash?: string
          transcript_id?: string
          tsv?: unknown
        }
        Relationships: []
      }
      episode_transcripts: {
        Row: {
          audio_bytes: number | null
          content_hash: string | null
          cost_usd: number | null
          created_at: string
          duration_seconds: number | null
          episode_id: string
          error_reason: string | null
          id: string
          input_tokens: number | null
          language: string | null
          latency_ms: number | null
          model: string
          output_tokens: number | null
          podcast_id: string
          public_display: boolean
          rights_status: string
          segments: Json | null
          source: string | null
          status: string
          transcript: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audio_bytes?: number | null
          content_hash?: string | null
          cost_usd?: number | null
          created_at?: string
          duration_seconds?: number | null
          episode_id: string
          error_reason?: string | null
          id?: string
          input_tokens?: number | null
          language?: string | null
          latency_ms?: number | null
          model: string
          output_tokens?: number | null
          podcast_id: string
          public_display?: boolean
          rights_status?: string
          segments?: Json | null
          source?: string | null
          status?: string
          transcript: string
          updated_at?: string
        }
        Update: {
          audio_bytes?: number | null
          content_hash?: string | null
          cost_usd?: number | null
          created_at?: string
          duration_seconds?: number | null
          episode_id?: string
          error_reason?: string | null
          id?: string
          input_tokens?: number | null
          language?: string | null
          latency_ms?: number | null
          model?: string
          output_tokens?: number | null
          podcast_id?: string
          public_display?: boolean
          rights_status?: string
          segments?: Json | null
          source?: string | null
          status?: string
          transcript?: string
          updated_at?: string
        }
        Relationships: []
      }
      episode_youtube_links: {
        Row: {
          confidence: string
          created_at: string
          episode_id: string
          found_by: string | null
          id: string
          match_score: number | null
          metadata_refreshed_at: string | null
          podcast_id: string
          status: string
          updated_at: string
          validated_by: string | null
          validation_reason: NonNullable<Json>
          youtube_caption_available: boolean | null
          youtube_caption_checked_at: string | null
          youtube_channel_id: string | null
          youtube_description: string | null
          youtube_duration_seconds: number | null
          youtube_published_at: string | null
          youtube_title: string | null
          youtube_video_id: string
          youtube_view_count: number | null
        }
        ComputedFields: never
        Insert: {
          confidence?: string
          created_at?: string
          episode_id: string
          found_by?: string | null
          id?: string
          match_score?: number | null
          metadata_refreshed_at?: string | null
          podcast_id: string
          status?: string
          updated_at?: string
          validated_by?: string | null
          validation_reason?: NonNullable<Json>
          youtube_caption_available?: boolean | null
          youtube_caption_checked_at?: string | null
          youtube_channel_id?: string | null
          youtube_description?: string | null
          youtube_duration_seconds?: number | null
          youtube_published_at?: string | null
          youtube_title?: string | null
          youtube_video_id: string
          youtube_view_count?: number | null
        }
        Update: {
          confidence?: string
          created_at?: string
          episode_id?: string
          found_by?: string | null
          id?: string
          match_score?: number | null
          metadata_refreshed_at?: string | null
          podcast_id?: string
          status?: string
          updated_at?: string
          validated_by?: string | null
          validation_reason?: NonNullable<Json>
          youtube_caption_available?: boolean | null
          youtube_caption_checked_at?: string | null
          youtube_channel_id?: string | null
          youtube_description?: string | null
          youtube_duration_seconds?: number | null
          youtube_published_at?: string | null
          youtube_title?: string | null
          youtube_video_id?: string
          youtube_view_count?: number | null
        }
        Relationships: []
      }
      episodes: {
        Row: {
          ai_enrich_input_hash: string | null
          ai_enrich_prompt_version: string | null
          ai_enriched_at: string | null
          ai_entities_version: number
          ai_summary: string | null
          ai_summary_source: string | null
          apple_url: string | null
          audio_health_checked_at: string | null
          audio_health_status: string
          audio_manual_override: string | null
          audio_probe_attempted_at: string | null
          audio_repaired_at: string | null
          audio_repaired_from: string | null
          audio_repaired_source: string | null
          audio_url: string | null
          clean_text_status: string
          companies: string[] | null
          created_at: string
          description: string | null
          detected_language: string | null
          display_title: string | null
          duration_seconds: number | null
          entity_extraction_evidence: NonNullable<Json>
          episode_rank: number
          episode_rank_label: string | null
          episode_rank_reason: NonNullable<Json>
          episode_rank_updated_at: string | null
          episode_url: string | null
          foreign_score: number | null
          guid: string | null
          hungarian_score: number | null
          id: string
          image_url: string | null
          ingredients: string[] | null
          institutions: string[]
          is_prefetch_placeholder: boolean
          language_checked_at: string | null
          language_evidence: NonNullable<Json>
          media_outlets: string[]
          mentioned: string[]
          organizations: NonNullable<Json>
          parties: string[]
          people: string[] | null
          podcast_id: string
          published_at: string | null
          publisher_media_admission_v1: Json | null
          search_text: string | null
          search_tsv: unknown
          seo_description: string | null
          seo_title: string | null
          slug: string
          spotify_url: string | null
          summary: string | null
          tickers: string[] | null
          title: string
          topic_extracted_at: string | null
          topic_extraction_status: string
          topic_extraction_version: number
          topics: string[] | null
          updated_at: string
          youtube_match_score: number | null
          youtube_paired_at: string | null
          youtube_pairing_status: string
          youtube_url: string | null
          youtube_video_id: string | null
        }
        ComputedFields: never
        Insert: {
          ai_enrich_input_hash?: string | null
          ai_enrich_prompt_version?: string | null
          ai_enriched_at?: string | null
          ai_entities_version?: number
          ai_summary?: string | null
          ai_summary_source?: string | null
          apple_url?: string | null
          audio_health_checked_at?: string | null
          audio_health_status?: string
          audio_manual_override?: string | null
          audio_probe_attempted_at?: string | null
          audio_repaired_at?: string | null
          audio_repaired_from?: string | null
          audio_repaired_source?: string | null
          audio_url?: string | null
          clean_text_status?: string
          companies?: string[] | null
          created_at?: string
          description?: string | null
          detected_language?: string | null
          display_title?: string | null
          duration_seconds?: number | null
          entity_extraction_evidence?: NonNullable<Json>
          episode_rank?: number
          episode_rank_label?: string | null
          episode_rank_reason?: NonNullable<Json>
          episode_rank_updated_at?: string | null
          episode_url?: string | null
          foreign_score?: number | null
          guid?: string | null
          hungarian_score?: number | null
          id?: string
          image_url?: string | null
          ingredients?: string[] | null
          institutions?: string[]
          is_prefetch_placeholder?: boolean
          language_checked_at?: string | null
          language_evidence?: NonNullable<Json>
          media_outlets?: string[]
          mentioned?: string[]
          organizations?: NonNullable<Json>
          parties?: string[]
          people?: string[] | null
          podcast_id: string
          published_at?: string | null
          publisher_media_admission_v1?: Json | null
          search_text?: string | null
          search_tsv?: unknown
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          spotify_url?: string | null
          summary?: string | null
          tickers?: string[] | null
          title: string
          topic_extracted_at?: string | null
          topic_extraction_status?: string
          topic_extraction_version?: number
          topics?: string[] | null
          updated_at?: string
          youtube_match_score?: number | null
          youtube_paired_at?: string | null
          youtube_pairing_status?: string
          youtube_url?: string | null
          youtube_video_id?: string | null
        }
        Update: {
          ai_enrich_input_hash?: string | null
          ai_enrich_prompt_version?: string | null
          ai_enriched_at?: string | null
          ai_entities_version?: number
          ai_summary?: string | null
          ai_summary_source?: string | null
          apple_url?: string | null
          audio_health_checked_at?: string | null
          audio_health_status?: string
          audio_manual_override?: string | null
          audio_probe_attempted_at?: string | null
          audio_repaired_at?: string | null
          audio_repaired_from?: string | null
          audio_repaired_source?: string | null
          audio_url?: string | null
          clean_text_status?: string
          companies?: string[] | null
          created_at?: string
          description?: string | null
          detected_language?: string | null
          display_title?: string | null
          duration_seconds?: number | null
          entity_extraction_evidence?: NonNullable<Json>
          episode_rank?: number
          episode_rank_label?: string | null
          episode_rank_reason?: NonNullable<Json>
          episode_rank_updated_at?: string | null
          episode_url?: string | null
          foreign_score?: number | null
          guid?: string | null
          hungarian_score?: number | null
          id?: string
          image_url?: string | null
          ingredients?: string[] | null
          institutions?: string[]
          is_prefetch_placeholder?: boolean
          language_checked_at?: string | null
          language_evidence?: NonNullable<Json>
          media_outlets?: string[]
          mentioned?: string[]
          organizations?: NonNullable<Json>
          parties?: string[]
          people?: string[] | null
          podcast_id?: string
          published_at?: string | null
          publisher_media_admission_v1?: Json | null
          search_text?: string | null
          search_tsv?: unknown
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          spotify_url?: string | null
          summary?: string | null
          tickers?: string[] | null
          title?: string
          topic_extracted_at?: string | null
          topic_extraction_status?: string
          topic_extraction_version?: number
          topics?: string[] | null
          updated_at?: string
          youtube_match_score?: number | null
          youtube_paired_at?: string | null
          youtube_pairing_status?: string
          youtube_url?: string | null
          youtube_video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      existing_rss_quality_backfill_batches: {
        Row: {
          applied: number | null
          approved_dry_run: number | null
          attempts: number
          completed_at: string | null
          created_at: string
          end_cursor: string | null
          end_ordinal: number | null
          episode_ids: string[]
          id: string
          lease_token: string
          lease_until: string
          outcomes: Json | null
          phase: string
          run_id: string
          skipped: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          applied?: number | null
          approved_dry_run?: number | null
          attempts?: number
          completed_at?: string | null
          created_at?: string
          end_cursor?: string | null
          end_ordinal?: number | null
          episode_ids: string[]
          id?: string
          lease_token: string
          lease_until: string
          outcomes?: Json | null
          phase: string
          run_id: string
          skipped?: number | null
          status?: string
        }
        Update: {
          applied?: number | null
          approved_dry_run?: number | null
          attempts?: number
          completed_at?: string | null
          created_at?: string
          end_cursor?: string | null
          end_ordinal?: number | null
          episode_ids?: string[]
          id?: string
          lease_token?: string
          lease_until?: string
          outcomes?: Json | null
          phase?: string
          run_id?: string
          skipped?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "existing_rss_quality_backfill_batches_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "existing_rss_quality_backfill_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      existing_rss_quality_backfill_priority: {
        Row: {
          episode_id: string
          impressions: number | null
          ordinal: number
          priority_lane: string
          run_id: string
        }
        ComputedFields: never
        Insert: {
          episode_id: string
          impressions?: number | null
          ordinal: number
          priority_lane: string
          run_id: string
        }
        Update: {
          episode_id?: string
          impressions?: number | null
          ordinal?: number
          priority_lane?: string
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "existing_rss_quality_backfill_priority_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "existing_rss_quality_backfill_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      existing_rss_quality_backfill_runs: {
        Row: {
          applied: number
          approved_dry_run: number
          catalog_cursor: string
          created_at: string
          id: string
          last_error: string | null
          max_rows: number
          mode: string
          phase: string
          priority_cursor: number
          processed: number
          skipped: number
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applied?: number
          approved_dry_run?: number
          catalog_cursor?: string
          created_at?: string
          id: string
          last_error?: string | null
          max_rows: number
          mode: string
          phase?: string
          priority_cursor?: number
          processed?: number
          skipped?: number
          state: string
          updated_at?: string
        }
        Update: {
          applied?: number
          approved_dry_run?: number
          catalog_cursor?: string
          created_at?: string
          id?: string
          last_error?: string | null
          max_rows?: number
          mode?: string
          phase?: string
          priority_cursor?: number
          processed?: number
          skipped?: number
          state?: string
          updated_at?: string
        }
        Relationships: []
      }
      existing_rss_quality_revalidation_log: {
        Row: {
          applied_at: string
          batch_id: string
          cleaned_sha256: string
          episode_id: string
          new_quality_reasons: string[]
          new_quality_status: string
          new_quality_version: string
          old_quality_reasons: string[] | null
          old_quality_status: string | null
          old_quality_version: string | null
          old_source_type: string | null
          rolled_back_at: string | null
          source_hash: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          batch_id: string
          cleaned_sha256: string
          episode_id: string
          new_quality_reasons: string[]
          new_quality_status: string
          new_quality_version: string
          old_quality_reasons?: string[] | null
          old_quality_status?: string | null
          old_quality_version?: string | null
          old_source_type?: string | null
          rolled_back_at?: string | null
          source_hash: string
        }
        Update: {
          applied_at?: string
          batch_id?: string
          cleaned_sha256?: string
          episode_id?: string
          new_quality_reasons?: string[]
          new_quality_status?: string
          new_quality_version?: string
          old_quality_reasons?: string[] | null
          old_quality_status?: string | null
          old_quality_version?: string | null
          old_source_type?: string | null
          rolled_back_at?: string | null
          source_hash?: string
        }
        Relationships: []
      }
      external_ai_budget_grants: {
        Row: {
          account_ceiling_usd: number
          baseline: NonNullable<Json>
          created_at: string
          daily_cap_usd: number
          expires_at: string
          granted_by: string
          id: string
          legacy_cap_usd: number
          paused_reason: string | null
          pilot_cap_usd: number
          provider: string
          starts_at: string
          status: string
          total_cap_usd: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_ceiling_usd: number
          baseline?: NonNullable<Json>
          created_at?: string
          daily_cap_usd: number
          expires_at: string
          granted_by: string
          id: string
          legacy_cap_usd: number
          paused_reason?: string | null
          pilot_cap_usd: number
          provider: string
          starts_at?: string
          status?: string
          total_cap_usd: number
          updated_at?: string
        }
        Update: {
          account_ceiling_usd?: number
          baseline?: NonNullable<Json>
          created_at?: string
          daily_cap_usd?: number
          expires_at?: string
          granted_by?: string
          id?: string
          legacy_cap_usd?: number
          paused_reason?: string | null
          pilot_cap_usd?: number
          provider?: string
          starts_at?: string
          status?: string
          total_cap_usd?: number
          updated_at?: string
        }
        Relationships: []
      }
      external_ai_budget_ledger: {
        Row: {
          actual_usd: number | null
          carryover: boolean
          created_at: string
          grant_id: string
          lane: string
          ref: string
          reserved_usd: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_usd?: number | null
          carryover?: boolean
          created_at?: string
          grant_id: string
          lane: string
          ref: string
          reserved_usd?: number
          status: string
          updated_at?: string
        }
        Update: {
          actual_usd?: number | null
          carryover?: boolean
          created_at?: string
          grant_id?: string
          lane?: string
          ref?: string
          reserved_usd?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "external_ai_budget_ledger_grant_id_fkey"
            columns: ["grant_id"]
            isOneToOne: false
            referencedRelation: "external_ai_budget_grants"
            referencedColumns: ["id"]
          },
        ]
      }
      external_transcript_audit: {
        Row: {
          audio_bytes: number | null
          cost_usd: number | null
          created_at: string
          duration_seconds: number | null
          episode_id: string | null
          error_reason: string | null
          id: string
          latency_ms: number | null
          model: string | null
          source: string
          status: string
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          audio_bytes?: number | null
          cost_usd?: number | null
          created_at?: string
          duration_seconds?: number | null
          episode_id?: string | null
          error_reason?: string | null
          id?: string
          latency_ms?: number | null
          model?: string | null
          source: string
          status: string
          worker_id?: string | null
        }
        Update: {
          audio_bytes?: number | null
          cost_usd?: number | null
          created_at?: string
          duration_seconds?: number | null
          episode_id?: string | null
          error_reason?: string | null
          id?: string
          latency_ms?: number | null
          model?: string | null
          source?: string
          status?: string
          worker_id?: string | null
        }
        Relationships: []
      }
      foreign_purge_backup_20261007: {
        Row: {
          ai_category_alt: string | null
          ai_category_at: string | null
          ai_category_confidence: number | null
          ai_category_model: string | null
          ai_category_needs_review: boolean | null
          ai_enrich_input_hash: string | null
          ai_enrich_prompt_version: string | null
          ai_enriched_at: string | null
          ai_entities_version: number | null
          ai_quality_input_hash: string | null
          ai_quality_model: string | null
          ai_quality_reason: Json | null
          ai_quality_score: number | null
          ai_quality_updated_at: string | null
          ai_spam_score: number | null
          apple_url: string | null
          category: string | null
          consecutive_failure_count: number | null
          country: string | null
          crawl_priority: string | null
          crawl_state: string | null
          created_at: string | null
          deep_hydration_error: string | null
          deep_hydration_status: string | null
          deep_hydration_target: number | null
          description: string | null
          detected_language: string | null
          display_title: string | null
          featured: boolean | null
          featured_rank: number | null
          foreign_score: number | null
          full_backfill_completed_at: string | null
          hosts: string[] | null
          hosts_source: string | null
          hosts_updated_at: string | null
          hungarian_score: number | null
          hydrated_episode_count: number | null
          id: string | null
          image_url: string | null
          is_hungarian: boolean | null
          is_sample: boolean | null
          language: string | null
          language_checked_at: string | null
          language_decision: string | null
          language_evidence: Json | null
          language_rejection_reason: string | null
          last_deep_hydrated_at: string | null
          last_etag: string | null
          last_fetch_duplicate_count: number | null
          last_fetch_error: string | null
          last_fetch_new_count: number | null
          last_fetched_at: string | null
          last_modified: string | null
          last_rss_hunt_at: string | null
          manual_rank_boost: number | null
          next_fetch_at: string | null
          next_rss_hunt_at: string | null
          normalized_title: string | null
          notify_new_episodes: boolean | null
          pi_backfill_approved: boolean | null
          pi_backfill_completed_at: string | null
          pi_backfill_dry_run: Json | null
          pi_backfill_episode_count: number | null
          pi_backfill_error: string | null
          pi_backfill_peeked_at: string | null
          podiverzum_rank: number | null
          quarantined_until: string | null
          rank_label: string | null
          rank_reason: Json | null
          rank_updated_at: string | null
          refresh_interval_minutes: number | null
          rss_hunt_attempts: number | null
          rss_status: string | null
          rss_url: string | null
          rss_url_norm: string | null
          search_text: string | null
          search_tsv: unknown
          seo_description: string | null
          seo_title: string | null
          shadow_computed_at: string | null
          shadow_rank: number | null
          shadow_rank_components: Json | null
          shadow_rank_tier: string | null
          slug: string | null
          source: string | null
          spotify_available_markets: string[] | null
          spotify_copyrights: Json | null
          spotify_description: string | null
          spotify_episodes_last_synced_at: string | null
          spotify_explicit: boolean | null
          spotify_followers: number | null
          spotify_html_description: string | null
          spotify_id: string | null
          spotify_image_url: string | null
          spotify_image_url_300: string | null
          spotify_image_url_64: string | null
          spotify_image_url_640: string | null
          spotify_is_externally_hosted: boolean | null
          spotify_languages: string[] | null
          spotify_last_synced_at: string | null
          spotify_match_confidence: number | null
          spotify_match_method: string | null
          spotify_match_status: string | null
          spotify_media_type: string | null
          spotify_popularity: number | null
          spotify_publisher: string | null
          spotify_show_enriched_at: string | null
          spotify_total_episodes: number | null
          spotify_url: string | null
          summary: string | null
          title: string | null
          updated_at: string | null
          website_url: string | null
          youtube_channel_id: string | null
          youtube_channel_title: string | null
          youtube_episode_count: number | null
          youtube_last_episode_pair_at: string | null
          youtube_last_scouted_at: string | null
          youtube_paired_at: string | null
          youtube_pairing_status: string | null
          youtube_url: string | null
        }
        ComputedFields: never
        Insert: {
          ai_category_alt?: string | null
          ai_category_at?: string | null
          ai_category_confidence?: number | null
          ai_category_model?: string | null
          ai_category_needs_review?: boolean | null
          ai_enrich_input_hash?: string | null
          ai_enrich_prompt_version?: string | null
          ai_enriched_at?: string | null
          ai_entities_version?: number | null
          ai_quality_input_hash?: string | null
          ai_quality_model?: string | null
          ai_quality_reason?: Json | null
          ai_quality_score?: number | null
          ai_quality_updated_at?: string | null
          ai_spam_score?: number | null
          apple_url?: string | null
          category?: string | null
          consecutive_failure_count?: number | null
          country?: string | null
          crawl_priority?: string | null
          crawl_state?: string | null
          created_at?: string | null
          deep_hydration_error?: string | null
          deep_hydration_status?: string | null
          deep_hydration_target?: number | null
          description?: string | null
          detected_language?: string | null
          display_title?: string | null
          featured?: boolean | null
          featured_rank?: number | null
          foreign_score?: number | null
          full_backfill_completed_at?: string | null
          hosts?: string[] | null
          hosts_source?: string | null
          hosts_updated_at?: string | null
          hungarian_score?: number | null
          hydrated_episode_count?: number | null
          id?: string | null
          image_url?: string | null
          is_hungarian?: boolean | null
          is_sample?: boolean | null
          language?: string | null
          language_checked_at?: string | null
          language_decision?: string | null
          language_evidence?: Json | null
          language_rejection_reason?: string | null
          last_deep_hydrated_at?: string | null
          last_etag?: string | null
          last_fetch_duplicate_count?: number | null
          last_fetch_error?: string | null
          last_fetch_new_count?: number | null
          last_fetched_at?: string | null
          last_modified?: string | null
          last_rss_hunt_at?: string | null
          manual_rank_boost?: number | null
          next_fetch_at?: string | null
          next_rss_hunt_at?: string | null
          normalized_title?: string | null
          notify_new_episodes?: boolean | null
          pi_backfill_approved?: boolean | null
          pi_backfill_completed_at?: string | null
          pi_backfill_dry_run?: Json | null
          pi_backfill_episode_count?: number | null
          pi_backfill_error?: string | null
          pi_backfill_peeked_at?: string | null
          podiverzum_rank?: number | null
          quarantined_until?: string | null
          rank_label?: string | null
          rank_reason?: Json | null
          rank_updated_at?: string | null
          refresh_interval_minutes?: number | null
          rss_hunt_attempts?: number | null
          rss_status?: string | null
          rss_url?: string | null
          rss_url_norm?: string | null
          search_text?: string | null
          search_tsv?: unknown
          seo_description?: string | null
          seo_title?: string | null
          shadow_computed_at?: string | null
          shadow_rank?: number | null
          shadow_rank_components?: Json | null
          shadow_rank_tier?: string | null
          slug?: string | null
          source?: string | null
          spotify_available_markets?: string[] | null
          spotify_copyrights?: Json | null
          spotify_description?: string | null
          spotify_episodes_last_synced_at?: string | null
          spotify_explicit?: boolean | null
          spotify_followers?: number | null
          spotify_html_description?: string | null
          spotify_id?: string | null
          spotify_image_url?: string | null
          spotify_image_url_300?: string | null
          spotify_image_url_64?: string | null
          spotify_image_url_640?: string | null
          spotify_is_externally_hosted?: boolean | null
          spotify_languages?: string[] | null
          spotify_last_synced_at?: string | null
          spotify_match_confidence?: number | null
          spotify_match_method?: string | null
          spotify_match_status?: string | null
          spotify_media_type?: string | null
          spotify_popularity?: number | null
          spotify_publisher?: string | null
          spotify_show_enriched_at?: string | null
          spotify_total_episodes?: number | null
          spotify_url?: string | null
          summary?: string | null
          title?: string | null
          updated_at?: string | null
          website_url?: string | null
          youtube_channel_id?: string | null
          youtube_channel_title?: string | null
          youtube_episode_count?: number | null
          youtube_last_episode_pair_at?: string | null
          youtube_last_scouted_at?: string | null
          youtube_paired_at?: string | null
          youtube_pairing_status?: string | null
          youtube_url?: string | null
        }
        Update: {
          ai_category_alt?: string | null
          ai_category_at?: string | null
          ai_category_confidence?: number | null
          ai_category_model?: string | null
          ai_category_needs_review?: boolean | null
          ai_enrich_input_hash?: string | null
          ai_enrich_prompt_version?: string | null
          ai_enriched_at?: string | null
          ai_entities_version?: number | null
          ai_quality_input_hash?: string | null
          ai_quality_model?: string | null
          ai_quality_reason?: Json | null
          ai_quality_score?: number | null
          ai_quality_updated_at?: string | null
          ai_spam_score?: number | null
          apple_url?: string | null
          category?: string | null
          consecutive_failure_count?: number | null
          country?: string | null
          crawl_priority?: string | null
          crawl_state?: string | null
          created_at?: string | null
          deep_hydration_error?: string | null
          deep_hydration_status?: string | null
          deep_hydration_target?: number | null
          description?: string | null
          detected_language?: string | null
          display_title?: string | null
          featured?: boolean | null
          featured_rank?: number | null
          foreign_score?: number | null
          full_backfill_completed_at?: string | null
          hosts?: string[] | null
          hosts_source?: string | null
          hosts_updated_at?: string | null
          hungarian_score?: number | null
          hydrated_episode_count?: number | null
          id?: string | null
          image_url?: string | null
          is_hungarian?: boolean | null
          is_sample?: boolean | null
          language?: string | null
          language_checked_at?: string | null
          language_decision?: string | null
          language_evidence?: Json | null
          language_rejection_reason?: string | null
          last_deep_hydrated_at?: string | null
          last_etag?: string | null
          last_fetch_duplicate_count?: number | null
          last_fetch_error?: string | null
          last_fetch_new_count?: number | null
          last_fetched_at?: string | null
          last_modified?: string | null
          last_rss_hunt_at?: string | null
          manual_rank_boost?: number | null
          next_fetch_at?: string | null
          next_rss_hunt_at?: string | null
          normalized_title?: string | null
          notify_new_episodes?: boolean | null
          pi_backfill_approved?: boolean | null
          pi_backfill_completed_at?: string | null
          pi_backfill_dry_run?: Json | null
          pi_backfill_episode_count?: number | null
          pi_backfill_error?: string | null
          pi_backfill_peeked_at?: string | null
          podiverzum_rank?: number | null
          quarantined_until?: string | null
          rank_label?: string | null
          rank_reason?: Json | null
          rank_updated_at?: string | null
          refresh_interval_minutes?: number | null
          rss_hunt_attempts?: number | null
          rss_status?: string | null
          rss_url?: string | null
          rss_url_norm?: string | null
          search_text?: string | null
          search_tsv?: unknown
          seo_description?: string | null
          seo_title?: string | null
          shadow_computed_at?: string | null
          shadow_rank?: number | null
          shadow_rank_components?: Json | null
          shadow_rank_tier?: string | null
          slug?: string | null
          source?: string | null
          spotify_available_markets?: string[] | null
          spotify_copyrights?: Json | null
          spotify_description?: string | null
          spotify_episodes_last_synced_at?: string | null
          spotify_explicit?: boolean | null
          spotify_followers?: number | null
          spotify_html_description?: string | null
          spotify_id?: string | null
          spotify_image_url?: string | null
          spotify_image_url_300?: string | null
          spotify_image_url_64?: string | null
          spotify_image_url_640?: string | null
          spotify_is_externally_hosted?: boolean | null
          spotify_languages?: string[] | null
          spotify_last_synced_at?: string | null
          spotify_match_confidence?: number | null
          spotify_match_method?: string | null
          spotify_match_status?: string | null
          spotify_media_type?: string | null
          spotify_popularity?: number | null
          spotify_publisher?: string | null
          spotify_show_enriched_at?: string | null
          spotify_total_episodes?: number | null
          spotify_url?: string | null
          summary?: string | null
          title?: string | null
          updated_at?: string | null
          website_url?: string | null
          youtube_channel_id?: string | null
          youtube_channel_title?: string | null
          youtube_episode_count?: number | null
          youtube_last_episode_pair_at?: string | null
          youtube_last_scouted_at?: string | null
          youtube_paired_at?: string | null
          youtube_pairing_status?: string | null
          youtube_url?: string | null
        }
        Relationships: []
      }
      foreign_purge_backup_20261013_episodes: {
        Row: {
          ai_enrich_input_hash: string | null
          ai_enrich_prompt_version: string | null
          ai_enriched_at: string | null
          ai_entities_version: number | null
          ai_summary: string | null
          ai_summary_source: string | null
          apple_url: string | null
          audio_probe_attempted_at: string | null
          audio_url: string | null
          clean_text_status: string | null
          companies: string[] | null
          created_at: string | null
          description: string | null
          detected_language: string | null
          display_title: string | null
          duration_seconds: number | null
          entity_extraction_evidence: Json | null
          episode_rank: number | null
          episode_rank_label: string | null
          episode_rank_reason: Json | null
          episode_rank_updated_at: string | null
          episode_url: string | null
          foreign_score: number | null
          guid: string | null
          hungarian_score: number | null
          id: string | null
          image_url: string | null
          ingredients: string[] | null
          institutions: string[] | null
          is_prefetch_placeholder: boolean | null
          language_checked_at: string | null
          language_evidence: Json | null
          media_outlets: string[] | null
          mentioned: string[] | null
          organizations: Json | null
          parties: string[] | null
          people: string[] | null
          podcast_id: string | null
          published_at: string | null
          search_text: string | null
          search_tsv: unknown
          seo_description: string | null
          seo_title: string | null
          slug: string | null
          spotify_url: string | null
          summary: string | null
          tickers: string[] | null
          title: string | null
          topic_extracted_at: string | null
          topic_extraction_status: string | null
          topic_extraction_version: number | null
          topics: string[] | null
          updated_at: string | null
          youtube_match_score: number | null
          youtube_paired_at: string | null
          youtube_pairing_status: string | null
          youtube_url: string | null
          youtube_video_id: string | null
        }
        ComputedFields: never
        Insert: {
          ai_enrich_input_hash?: string | null
          ai_enrich_prompt_version?: string | null
          ai_enriched_at?: string | null
          ai_entities_version?: number | null
          ai_summary?: string | null
          ai_summary_source?: string | null
          apple_url?: string | null
          audio_probe_attempted_at?: string | null
          audio_url?: string | null
          clean_text_status?: string | null
          companies?: string[] | null
          created_at?: string | null
          description?: string | null
          detected_language?: string | null
          display_title?: string | null
          duration_seconds?: number | null
          entity_extraction_evidence?: Json | null
          episode_rank?: number | null
          episode_rank_label?: string | null
          episode_rank_reason?: Json | null
          episode_rank_updated_at?: string | null
          episode_url?: string | null
          foreign_score?: number | null
          guid?: string | null
          hungarian_score?: number | null
          id?: string | null
          image_url?: string | null
          ingredients?: string[] | null
          institutions?: string[] | null
          is_prefetch_placeholder?: boolean | null
          language_checked_at?: string | null
          language_evidence?: Json | null
          media_outlets?: string[] | null
          mentioned?: string[] | null
          organizations?: Json | null
          parties?: string[] | null
          people?: string[] | null
          podcast_id?: string | null
          published_at?: string | null
          search_text?: string | null
          search_tsv?: unknown
          seo_description?: string | null
          seo_title?: string | null
          slug?: string | null
          spotify_url?: string | null
          summary?: string | null
          tickers?: string[] | null
          title?: string | null
          topic_extracted_at?: string | null
          topic_extraction_status?: string | null
          topic_extraction_version?: number | null
          topics?: string[] | null
          updated_at?: string | null
          youtube_match_score?: number | null
          youtube_paired_at?: string | null
          youtube_pairing_status?: string | null
          youtube_url?: string | null
          youtube_video_id?: string | null
        }
        Update: {
          ai_enrich_input_hash?: string | null
          ai_enrich_prompt_version?: string | null
          ai_enriched_at?: string | null
          ai_entities_version?: number | null
          ai_summary?: string | null
          ai_summary_source?: string | null
          apple_url?: string | null
          audio_probe_attempted_at?: string | null
          audio_url?: string | null
          clean_text_status?: string | null
          companies?: string[] | null
          created_at?: string | null
          description?: string | null
          detected_language?: string | null
          display_title?: string | null
          duration_seconds?: number | null
          entity_extraction_evidence?: Json | null
          episode_rank?: number | null
          episode_rank_label?: string | null
          episode_rank_reason?: Json | null
          episode_rank_updated_at?: string | null
          episode_url?: string | null
          foreign_score?: number | null
          guid?: string | null
          hungarian_score?: number | null
          id?: string | null
          image_url?: string | null
          ingredients?: string[] | null
          institutions?: string[] | null
          is_prefetch_placeholder?: boolean | null
          language_checked_at?: string | null
          language_evidence?: Json | null
          media_outlets?: string[] | null
          mentioned?: string[] | null
          organizations?: Json | null
          parties?: string[] | null
          people?: string[] | null
          podcast_id?: string | null
          published_at?: string | null
          search_text?: string | null
          search_tsv?: unknown
          seo_description?: string | null
          seo_title?: string | null
          slug?: string | null
          spotify_url?: string | null
          summary?: string | null
          tickers?: string[] | null
          title?: string | null
          topic_extracted_at?: string | null
          topic_extraction_status?: string | null
          topic_extraction_version?: number | null
          topics?: string[] | null
          updated_at?: string | null
          youtube_match_score?: number | null
          youtube_paired_at?: string | null
          youtube_pairing_status?: string | null
          youtube_url?: string | null
          youtube_video_id?: string | null
        }
        Relationships: []
      }
      foreign_purge_backup_20261013_podcasts: {
        Row: {
          ai_category_alt: string | null
          ai_category_at: string | null
          ai_category_confidence: number | null
          ai_category_model: string | null
          ai_category_needs_review: boolean | null
          ai_enrich_input_hash: string | null
          ai_enrich_prompt_version: string | null
          ai_enriched_at: string | null
          ai_entities_version: number | null
          ai_quality_input_hash: string | null
          ai_quality_model: string | null
          ai_quality_reason: Json | null
          ai_quality_score: number | null
          ai_quality_updated_at: string | null
          ai_spam_score: number | null
          apple_url: string | null
          category: string | null
          consecutive_failure_count: number | null
          country: string | null
          crawl_priority: string | null
          crawl_state: string | null
          created_at: string | null
          deep_hydration_error: string | null
          deep_hydration_status: string | null
          deep_hydration_target: number | null
          description: string | null
          detected_language: string | null
          display_title: string | null
          featured: boolean | null
          featured_rank: number | null
          foreign_score: number | null
          full_backfill_completed_at: string | null
          hosts: string[] | null
          hosts_source: string | null
          hosts_updated_at: string | null
          hungarian_score: number | null
          hydrated_episode_count: number | null
          id: string | null
          image_url: string | null
          is_hungarian: boolean | null
          is_sample: boolean | null
          language: string | null
          language_checked_at: string | null
          language_decision: string | null
          language_evidence: Json | null
          language_rejection_reason: string | null
          last_deep_hydrated_at: string | null
          last_etag: string | null
          last_fetch_duplicate_count: number | null
          last_fetch_error: string | null
          last_fetch_new_count: number | null
          last_fetched_at: string | null
          last_modified: string | null
          last_rss_hunt_at: string | null
          manual_rank_boost: number | null
          next_fetch_at: string | null
          next_rss_hunt_at: string | null
          normalized_title: string | null
          notify_new_episodes: boolean | null
          pi_backfill_approved: boolean | null
          pi_backfill_completed_at: string | null
          pi_backfill_dry_run: Json | null
          pi_backfill_episode_count: number | null
          pi_backfill_error: string | null
          pi_backfill_peeked_at: string | null
          podiverzum_rank: number | null
          quarantined_until: string | null
          rank_label: string | null
          rank_reason: Json | null
          rank_updated_at: string | null
          refresh_interval_minutes: number | null
          rss_hunt_attempts: number | null
          rss_status: string | null
          rss_url: string | null
          rss_url_norm: string | null
          search_text: string | null
          search_tsv: unknown
          seo_description: string | null
          seo_title: string | null
          shadow_computed_at: string | null
          shadow_rank: number | null
          shadow_rank_components: Json | null
          shadow_rank_tier: string | null
          slug: string | null
          source: string | null
          spotify_available_markets: string[] | null
          spotify_copyrights: Json | null
          spotify_description: string | null
          spotify_episodes_last_synced_at: string | null
          spotify_explicit: boolean | null
          spotify_followers: number | null
          spotify_html_description: string | null
          spotify_id: string | null
          spotify_image_url: string | null
          spotify_image_url_300: string | null
          spotify_image_url_64: string | null
          spotify_image_url_640: string | null
          spotify_is_externally_hosted: boolean | null
          spotify_languages: string[] | null
          spotify_last_synced_at: string | null
          spotify_match_confidence: number | null
          spotify_match_method: string | null
          spotify_match_status: string | null
          spotify_media_type: string | null
          spotify_popularity: number | null
          spotify_publisher: string | null
          spotify_show_enriched_at: string | null
          spotify_total_episodes: number | null
          spotify_url: string | null
          summary: string | null
          title: string | null
          updated_at: string | null
          website_url: string | null
          youtube_channel_id: string | null
          youtube_channel_title: string | null
          youtube_episode_count: number | null
          youtube_last_episode_pair_at: string | null
          youtube_last_scouted_at: string | null
          youtube_paired_at: string | null
          youtube_pairing_status: string | null
          youtube_url: string | null
        }
        ComputedFields: never
        Insert: {
          ai_category_alt?: string | null
          ai_category_at?: string | null
          ai_category_confidence?: number | null
          ai_category_model?: string | null
          ai_category_needs_review?: boolean | null
          ai_enrich_input_hash?: string | null
          ai_enrich_prompt_version?: string | null
          ai_enriched_at?: string | null
          ai_entities_version?: number | null
          ai_quality_input_hash?: string | null
          ai_quality_model?: string | null
          ai_quality_reason?: Json | null
          ai_quality_score?: number | null
          ai_quality_updated_at?: string | null
          ai_spam_score?: number | null
          apple_url?: string | null
          category?: string | null
          consecutive_failure_count?: number | null
          country?: string | null
          crawl_priority?: string | null
          crawl_state?: string | null
          created_at?: string | null
          deep_hydration_error?: string | null
          deep_hydration_status?: string | null
          deep_hydration_target?: number | null
          description?: string | null
          detected_language?: string | null
          display_title?: string | null
          featured?: boolean | null
          featured_rank?: number | null
          foreign_score?: number | null
          full_backfill_completed_at?: string | null
          hosts?: string[] | null
          hosts_source?: string | null
          hosts_updated_at?: string | null
          hungarian_score?: number | null
          hydrated_episode_count?: number | null
          id?: string | null
          image_url?: string | null
          is_hungarian?: boolean | null
          is_sample?: boolean | null
          language?: string | null
          language_checked_at?: string | null
          language_decision?: string | null
          language_evidence?: Json | null
          language_rejection_reason?: string | null
          last_deep_hydrated_at?: string | null
          last_etag?: string | null
          last_fetch_duplicate_count?: number | null
          last_fetch_error?: string | null
          last_fetch_new_count?: number | null
          last_fetched_at?: string | null
          last_modified?: string | null
          last_rss_hunt_at?: string | null
          manual_rank_boost?: number | null
          next_fetch_at?: string | null
          next_rss_hunt_at?: string | null
          normalized_title?: string | null
          notify_new_episodes?: boolean | null
          pi_backfill_approved?: boolean | null
          pi_backfill_completed_at?: string | null
          pi_backfill_dry_run?: Json | null
          pi_backfill_episode_count?: number | null
          pi_backfill_error?: string | null
          pi_backfill_peeked_at?: string | null
          podiverzum_rank?: number | null
          quarantined_until?: string | null
          rank_label?: string | null
          rank_reason?: Json | null
          rank_updated_at?: string | null
          refresh_interval_minutes?: number | null
          rss_hunt_attempts?: number | null
          rss_status?: string | null
          rss_url?: string | null
          rss_url_norm?: string | null
          search_text?: string | null
          search_tsv?: unknown
          seo_description?: string | null
          seo_title?: string | null
          shadow_computed_at?: string | null
          shadow_rank?: number | null
          shadow_rank_components?: Json | null
          shadow_rank_tier?: string | null
          slug?: string | null
          source?: string | null
          spotify_available_markets?: string[] | null
          spotify_copyrights?: Json | null
          spotify_description?: string | null
          spotify_episodes_last_synced_at?: string | null
          spotify_explicit?: boolean | null
          spotify_followers?: number | null
          spotify_html_description?: string | null
          spotify_id?: string | null
          spotify_image_url?: string | null
          spotify_image_url_300?: string | null
          spotify_image_url_64?: string | null
          spotify_image_url_640?: string | null
          spotify_is_externally_hosted?: boolean | null
          spotify_languages?: string[] | null
          spotify_last_synced_at?: string | null
          spotify_match_confidence?: number | null
          spotify_match_method?: string | null
          spotify_match_status?: string | null
          spotify_media_type?: string | null
          spotify_popularity?: number | null
          spotify_publisher?: string | null
          spotify_show_enriched_at?: string | null
          spotify_total_episodes?: number | null
          spotify_url?: string | null
          summary?: string | null
          title?: string | null
          updated_at?: string | null
          website_url?: string | null
          youtube_channel_id?: string | null
          youtube_channel_title?: string | null
          youtube_episode_count?: number | null
          youtube_last_episode_pair_at?: string | null
          youtube_last_scouted_at?: string | null
          youtube_paired_at?: string | null
          youtube_pairing_status?: string | null
          youtube_url?: string | null
        }
        Update: {
          ai_category_alt?: string | null
          ai_category_at?: string | null
          ai_category_confidence?: number | null
          ai_category_model?: string | null
          ai_category_needs_review?: boolean | null
          ai_enrich_input_hash?: string | null
          ai_enrich_prompt_version?: string | null
          ai_enriched_at?: string | null
          ai_entities_version?: number | null
          ai_quality_input_hash?: string | null
          ai_quality_model?: string | null
          ai_quality_reason?: Json | null
          ai_quality_score?: number | null
          ai_quality_updated_at?: string | null
          ai_spam_score?: number | null
          apple_url?: string | null
          category?: string | null
          consecutive_failure_count?: number | null
          country?: string | null
          crawl_priority?: string | null
          crawl_state?: string | null
          created_at?: string | null
          deep_hydration_error?: string | null
          deep_hydration_status?: string | null
          deep_hydration_target?: number | null
          description?: string | null
          detected_language?: string | null
          display_title?: string | null
          featured?: boolean | null
          featured_rank?: number | null
          foreign_score?: number | null
          full_backfill_completed_at?: string | null
          hosts?: string[] | null
          hosts_source?: string | null
          hosts_updated_at?: string | null
          hungarian_score?: number | null
          hydrated_episode_count?: number | null
          id?: string | null
          image_url?: string | null
          is_hungarian?: boolean | null
          is_sample?: boolean | null
          language?: string | null
          language_checked_at?: string | null
          language_decision?: string | null
          language_evidence?: Json | null
          language_rejection_reason?: string | null
          last_deep_hydrated_at?: string | null
          last_etag?: string | null
          last_fetch_duplicate_count?: number | null
          last_fetch_error?: string | null
          last_fetch_new_count?: number | null
          last_fetched_at?: string | null
          last_modified?: string | null
          last_rss_hunt_at?: string | null
          manual_rank_boost?: number | null
          next_fetch_at?: string | null
          next_rss_hunt_at?: string | null
          normalized_title?: string | null
          notify_new_episodes?: boolean | null
          pi_backfill_approved?: boolean | null
          pi_backfill_completed_at?: string | null
          pi_backfill_dry_run?: Json | null
          pi_backfill_episode_count?: number | null
          pi_backfill_error?: string | null
          pi_backfill_peeked_at?: string | null
          podiverzum_rank?: number | null
          quarantined_until?: string | null
          rank_label?: string | null
          rank_reason?: Json | null
          rank_updated_at?: string | null
          refresh_interval_minutes?: number | null
          rss_hunt_attempts?: number | null
          rss_status?: string | null
          rss_url?: string | null
          rss_url_norm?: string | null
          search_text?: string | null
          search_tsv?: unknown
          seo_description?: string | null
          seo_title?: string | null
          shadow_computed_at?: string | null
          shadow_rank?: number | null
          shadow_rank_components?: Json | null
          shadow_rank_tier?: string | null
          slug?: string | null
          source?: string | null
          spotify_available_markets?: string[] | null
          spotify_copyrights?: Json | null
          spotify_description?: string | null
          spotify_episodes_last_synced_at?: string | null
          spotify_explicit?: boolean | null
          spotify_followers?: number | null
          spotify_html_description?: string | null
          spotify_id?: string | null
          spotify_image_url?: string | null
          spotify_image_url_300?: string | null
          spotify_image_url_64?: string | null
          spotify_image_url_640?: string | null
          spotify_is_externally_hosted?: boolean | null
          spotify_languages?: string[] | null
          spotify_last_synced_at?: string | null
          spotify_match_confidence?: number | null
          spotify_match_method?: string | null
          spotify_match_status?: string | null
          spotify_media_type?: string | null
          spotify_popularity?: number | null
          spotify_publisher?: string | null
          spotify_show_enriched_at?: string | null
          spotify_total_episodes?: number | null
          spotify_url?: string | null
          summary?: string | null
          title?: string | null
          updated_at?: string | null
          website_url?: string | null
          youtube_channel_id?: string | null
          youtube_channel_title?: string | null
          youtube_episode_count?: number | null
          youtube_last_episode_pair_at?: string | null
          youtube_last_scouted_at?: string | null
          youtube_paired_at?: string | null
          youtube_pairing_status?: string | null
          youtube_url?: string | null
        }
        Relationships: []
      }
      growth_runs: {
        Row: {
          error: string | null
          finished_at: string | null
          id: string
          ok: boolean
          started_at: string
          stats: NonNullable<Json>
          trigger: string
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          finished_at?: string | null
          id?: string
          ok?: boolean
          started_at?: string
          stats?: NonNullable<Json>
          trigger?: string
        }
        Update: {
          error?: string | null
          finished_at?: string | null
          id?: string
          ok?: boolean
          started_at?: string
          stats?: NonNullable<Json>
          trigger?: string
        }
        Relationships: []
      }
      gsc_query_daily: {
        Row: {
          clicks: number
          ctr: number
          date: string
          fetched_at: string
          id: number
          impressions: number
          page: string
          position: number
          query: string
          site_url: string
        }
        ComputedFields: never
        Insert: {
          clicks?: number
          ctr?: number
          date: string
          fetched_at?: string
          id?: number
          impressions?: number
          page: string
          position?: number
          query: string
          site_url: string
        }
        Update: {
          clicks?: number
          ctr?: number
          date?: string
          fetched_at?: string
          id?: number
          impressions?: number
          page?: string
          position?: number
          query?: string
          site_url?: string
        }
        Relationships: []
      }
      gsc_site_daily: {
        Row: {
          clicks: number
          ctr: number
          data_state: string
          date: string
          detail_clicks: number | null
          detail_complete: boolean
          detail_fetched_at: string | null
          detail_impressions: number | null
          detail_rows: number | null
          impressions: number
          position: number
          site_url: string
          totals_fetched_at: string
        }
        ComputedFields: never
        Insert: {
          clicks?: number
          ctr?: number
          data_state?: string
          date: string
          detail_clicks?: number | null
          detail_complete?: boolean
          detail_fetched_at?: string | null
          detail_impressions?: number | null
          detail_rows?: number | null
          impressions?: number
          position?: number
          site_url: string
          totals_fetched_at?: string
        }
        Update: {
          clicks?: number
          ctr?: number
          data_state?: string
          date?: string
          detail_clicks?: number | null
          detail_complete?: boolean
          detail_fetched_at?: string | null
          detail_impressions?: number | null
          detail_rows?: number | null
          impressions?: number
          position?: number
          site_url?: string
          totals_fetched_at?: string
        }
        Relationships: []
      }
      gsc_weekly_insights: {
        Row: {
          ai_model: string | null
          ai_recommendations: NonNullable<Json>
          ai_summary: string | null
          created_at: string
          deltas: NonNullable<Json>
          falling_queries: NonNullable<Json>
          id: string
          raw_meta: NonNullable<Json>
          rising_queries: NonNullable<Json>
          site_url: string
          striking_distance: NonNullable<Json>
          top_pages: NonNullable<Json>
          top_queries: NonNullable<Json>
          totals: NonNullable<Json>
          week_end: string
          week_start: string
          zero_click_high_impr: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          ai_model?: string | null
          ai_recommendations?: NonNullable<Json>
          ai_summary?: string | null
          created_at?: string
          deltas?: NonNullable<Json>
          falling_queries?: NonNullable<Json>
          id?: string
          raw_meta?: NonNullable<Json>
          rising_queries?: NonNullable<Json>
          site_url: string
          striking_distance?: NonNullable<Json>
          top_pages?: NonNullable<Json>
          top_queries?: NonNullable<Json>
          totals?: NonNullable<Json>
          week_end: string
          week_start: string
          zero_click_high_impr?: NonNullable<Json>
        }
        Update: {
          ai_model?: string | null
          ai_recommendations?: NonNullable<Json>
          ai_summary?: string | null
          created_at?: string
          deltas?: NonNullable<Json>
          falling_queries?: NonNullable<Json>
          id?: string
          raw_meta?: NonNullable<Json>
          rising_queries?: NonNullable<Json>
          site_url?: string
          striking_distance?: NonNullable<Json>
          top_pages?: NonNullable<Json>
          top_queries?: NonNullable<Json>
          totals?: NonNullable<Json>
          week_end?: string
          week_start?: string
          zero_click_high_impr?: NonNullable<Json>
        }
        Relationships: []
      }
      hu_archive_backfill_runs: {
        Row: {
          ai_backlog_after: number | null
          ai_backlog_before: number | null
          created_at: string
          details: NonNullable<Json>
          duplicates_skipped: number
          embedding_backlog_after: number | null
          embedding_backlog_before: number | null
          error_message: string | null
          failed_feeds: number
          finished_at: string | null
          id: string
          new_episodes_inserted: number
          podcasts_processed: number
          runtime_ms: number | null
          skipped_reason: string | null
          started_at: string
          status: string
          throttled: boolean
          tier_filter: string[]
          trigger_source: string
        }
        ComputedFields: never
        Insert: {
          ai_backlog_after?: number | null
          ai_backlog_before?: number | null
          created_at?: string
          details?: NonNullable<Json>
          duplicates_skipped?: number
          embedding_backlog_after?: number | null
          embedding_backlog_before?: number | null
          error_message?: string | null
          failed_feeds?: number
          finished_at?: string | null
          id?: string
          new_episodes_inserted?: number
          podcasts_processed?: number
          runtime_ms?: number | null
          skipped_reason?: string | null
          started_at?: string
          status?: string
          throttled?: boolean
          tier_filter?: string[]
          trigger_source?: string
        }
        Update: {
          ai_backlog_after?: number | null
          ai_backlog_before?: number | null
          created_at?: string
          details?: NonNullable<Json>
          duplicates_skipped?: number
          embedding_backlog_after?: number | null
          embedding_backlog_before?: number | null
          error_message?: string | null
          failed_feeds?: number
          finished_at?: string | null
          id?: string
          new_episodes_inserted?: number
          podcasts_processed?: number
          runtime_ms?: number | null
          skipped_reason?: string | null
          started_at?: string
          status?: string
          throttled?: boolean
          tier_filter?: string[]
          trigger_source?: string
        }
        Relationships: []
      }
      hu_v1_cutover_backup_20260529: {
        Row: {
          backup_at: string
          old_podiverzum_rank: number | null
          old_rank_label: string | null
          old_rank_reason: Json | null
          old_rank_updated_at: string | null
          old_shadow_components: Json | null
          podcast_id: string
        }
        ComputedFields: never
        Insert: {
          backup_at?: string
          old_podiverzum_rank?: number | null
          old_rank_label?: string | null
          old_rank_reason?: Json | null
          old_rank_updated_at?: string | null
          old_shadow_components?: Json | null
          podcast_id: string
        }
        Update: {
          backup_at?: string
          old_podiverzum_rank?: number | null
          old_rank_label?: string | null
          old_rank_reason?: Json | null
          old_rank_updated_at?: string | null
          old_shadow_components?: Json | null
          podcast_id?: string
        }
        Relationships: []
      }
      import_rank_public_quality_guard_20260530: {
        Row: {
          backup_at: string
          guard_reason: string
          old_podiverzum_rank: number | null
          old_rank_label: string | null
          old_rank_reason: Json | null
          old_shadow_rank: number | null
          old_shadow_rank_components: Json | null
          old_shadow_rank_tier: string | null
          podcast_id: string
        }
        ComputedFields: never
        Insert: {
          backup_at?: string
          guard_reason: string
          old_podiverzum_rank?: number | null
          old_rank_label?: string | null
          old_rank_reason?: Json | null
          old_shadow_rank?: number | null
          old_shadow_rank_components?: Json | null
          old_shadow_rank_tier?: string | null
          podcast_id: string
        }
        Update: {
          backup_at?: string
          guard_reason?: string
          old_podiverzum_rank?: number | null
          old_rank_label?: string | null
          old_rank_reason?: Json | null
          old_shadow_rank?: number | null
          old_shadow_rank_components?: Json | null
          old_shadow_rank_tier?: string | null
          podcast_id?: string
        }
        Relationships: []
      }
      internal_job_tokens: {
        Row: {
          created_at: string
          job: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          job: string
          token?: string
        }
        Update: {
          created_at?: string
          job?: string
          token?: string
        }
        Relationships: []
      }
      landing_email_signups: {
        Row: {
          anonymous_session_id: string | null
          archetype_slug: string | null
          confirmed: boolean
          created_at: string
          email: string
          id: string
          source: string
          unsubscribed_at: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_session_id?: string | null
          archetype_slug?: string | null
          confirmed?: boolean
          created_at?: string
          email: string
          id?: string
          source?: string
          unsubscribed_at?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Update: {
          anonymous_session_id?: string | null
          archetype_slug?: string | null
          confirmed?: boolean
          created_at?: string
          email?: string
          id?: string
          source?: string
          unsubscribed_at?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Relationships: []
      }
      landing_events: {
        Row: {
          anonymous_session_id: string
          created_at: string
          device_type: string | null
          event_name: string
          id: string
          landing_variant: string | null
          meta: NonNullable<Json>
          path: string | null
          referrer_domain: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_session_id: string
          created_at?: string
          device_type?: string | null
          event_name: string
          id?: string
          landing_variant?: string | null
          meta?: NonNullable<Json>
          path?: string | null
          referrer_domain?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Update: {
          anonymous_session_id?: string
          created_at?: string
          device_type?: string | null
          event_name?: string
          id?: string
          landing_variant?: string | null
          meta?: NonNullable<Json>
          path?: string | null
          referrer_domain?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Relationships: []
      }
      legacy_editorial_review_apply_log: {
        Row: {
          after_fields: NonNullable<Json>
          after_fingerprint: string
          after_seo_state: NonNullable<Json>
          applied_at: string
          before_fields: NonNullable<Json>
          before_seo_state: NonNullable<Json>
          clean_hash: string
          episode_id: string
          extension_kind: string | null
          job_id: string
          original_ai_enriched_at: string | null
          prior_restore_digest: string | null
          rolled_back_at: string | null
          state_existed: boolean | null
        }
        ComputedFields: never
        Insert: {
          after_fields: NonNullable<Json>
          after_fingerprint: string
          after_seo_state: NonNullable<Json>
          applied_at?: string
          before_fields: NonNullable<Json>
          before_seo_state: NonNullable<Json>
          clean_hash: string
          episode_id: string
          extension_kind?: string | null
          job_id: string
          original_ai_enriched_at?: string | null
          prior_restore_digest?: string | null
          rolled_back_at?: string | null
          state_existed?: boolean | null
        }
        Update: {
          after_fields?: NonNullable<Json>
          after_fingerprint?: string
          after_seo_state?: NonNullable<Json>
          applied_at?: string
          before_fields?: NonNullable<Json>
          before_seo_state?: NonNullable<Json>
          clean_hash?: string
          episode_id?: string
          extension_kind?: string | null
          job_id?: string
          original_ai_enriched_at?: string | null
          prior_restore_digest?: string | null
          rolled_back_at?: string | null
          state_existed?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "legacy_editorial_review_apply_log_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "legacy_editorial_review_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      legacy_editorial_review_extension_requeues: {
        Row: {
          authorization_ref: string
          episode_id: string
          next_clean_hash: string
          previous_clean_hash: string | null
          previous_job_id: string | null
          previous_status: string
          requeued_at: string
          source_fingerprint: string
        }
        ComputedFields: never
        Insert: {
          authorization_ref: string
          episode_id: string
          next_clean_hash: string
          previous_clean_hash?: string | null
          previous_job_id?: string | null
          previous_status: string
          requeued_at?: string
          source_fingerprint: string
        }
        Update: {
          authorization_ref?: string
          episode_id?: string
          next_clean_hash?: string
          previous_clean_hash?: string | null
          previous_job_id?: string | null
          previous_status?: string
          requeued_at?: string
          source_fingerprint?: string
        }
        Relationships: [
          {
            foreignKeyName: "legacy_editorial_review_extension_requeues_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "legacy_editorial_review_items"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "legacy_editorial_review_extension_requeues_previous_job_id_fkey"
            columns: ["previous_job_id"]
            isOneToOne: false
            referencedRelation: "legacy_editorial_review_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      legacy_editorial_review_items: {
        Row: {
          episode_id: string
          error: string | null
          expected_clean_hash: string | null
          expected_summary_source: string
          final_fields: Json | null
          fingerprint: string | null
          job_id: string | null
          ordinal: number
          primary_usd: number | null
          proposals: Json | null
          second_usd: number | null
          signals: string[]
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          episode_id: string
          error?: string | null
          expected_clean_hash?: string | null
          expected_summary_source: string
          final_fields?: Json | null
          fingerprint?: string | null
          job_id?: string | null
          ordinal: number
          primary_usd?: number | null
          proposals?: Json | null
          second_usd?: number | null
          signals?: string[]
          status?: string
          updated_at?: string
        }
        Update: {
          episode_id?: string
          error?: string | null
          expected_clean_hash?: string | null
          expected_summary_source?: string
          final_fields?: Json | null
          fingerprint?: string | null
          job_id?: string | null
          ordinal?: number
          primary_usd?: number | null
          proposals?: Json | null
          second_usd?: number | null
          signals?: string[]
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "legacy_editorial_review_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "legacy_editorial_review_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "legacy_editorial_review_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "legacy_editorial_review_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "legacy_editorial_review_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "legacy_editorial_review_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "legacy_editorial_review_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      legacy_editorial_review_jobs: {
        Row: {
          actual_cost_usd: number | null
          created_at: string
          files: string[]
          id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          next_poll_at: string
          primary_batch_id: string | null
          primary_input_file_id: string | null
          reserved_cost_usd: number
          second_batch_id: string | null
          second_input_file_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_cost_usd?: number | null
          created_at?: string
          files?: string[]
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          next_poll_at?: string
          primary_batch_id?: string | null
          primary_input_file_id?: string | null
          reserved_cost_usd?: number
          second_batch_id?: string | null
          second_input_file_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          actual_cost_usd?: number | null
          created_at?: string
          files?: string[]
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          next_poll_at?: string
          primary_batch_id?: string | null
          primary_input_file_id?: string | null
          reserved_cost_usd?: number
          second_batch_id?: string | null
          second_input_file_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      legacy_public_rank_replacement_20260530: {
        Row: {
          podcast_id: string
          previous_podiverzum_rank: number | null
          previous_rank_label: string | null
          previous_rank_reason: Json | null
          previous_shadow_rank: number | null
          previous_shadow_rank_tier: string | null
          replaced_at: string
          title: string | null
        }
        ComputedFields: never
        Insert: {
          podcast_id: string
          previous_podiverzum_rank?: number | null
          previous_rank_label?: string | null
          previous_rank_reason?: Json | null
          previous_shadow_rank?: number | null
          previous_shadow_rank_tier?: string | null
          replaced_at?: string
          title?: string | null
        }
        Update: {
          podcast_id?: string
          previous_podiverzum_rank?: number | null
          previous_rank_label?: string | null
          previous_rank_reason?: Json | null
          previous_shadow_rank?: number | null
          previous_shadow_rank_tier?: string | null
          replaced_at?: string
          title?: string | null
        }
        Relationships: []
      }
      live_events: {
        Row: {
          created_at: string
          id: number
          kind: string
          payload: Json | null
          session_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          kind: string
          payload?: Json | null
          session_id?: string | null
        }
        Update: {
          created_at?: string
          id?: number
          kind?: string
          payload?: Json | null
          session_id?: string | null
        }
        Relationships: []
      }
      mood_collections: {
        Row: {
          accent_hsl: string | null
          active: boolean
          created_at: string
          default_reason_label: string | null
          description: string | null
          energy_level: string
          episode_ids: string[]
          evergreen_weight: number
          freshness_weight: number
          id: string
          is_indexable: boolean
          mood: string
          negative_title_patterns: string[] | null
          negative_topic_hints: string[]
          podcast_ids: string[]
          positive_topic_hints: string[]
          preferred_duration_max: number | null
          preferred_duration_min: number | null
          recommended_episode_count: number
          seed_embedding: string | null
          seed_query: string | null
          short_description: string | null
          slug: string
          sort_order: number
          source_quality_weight: number
          time_affinity: NonNullable<Json>
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent_hsl?: string | null
          active?: boolean
          created_at?: string
          default_reason_label?: string | null
          description?: string | null
          energy_level?: string
          episode_ids?: string[]
          evergreen_weight?: number
          freshness_weight?: number
          id?: string
          is_indexable?: boolean
          mood: string
          negative_title_patterns?: string[] | null
          negative_topic_hints?: string[]
          podcast_ids?: string[]
          positive_topic_hints?: string[]
          preferred_duration_max?: number | null
          preferred_duration_min?: number | null
          recommended_episode_count?: number
          seed_embedding?: string | null
          seed_query?: string | null
          short_description?: string | null
          slug: string
          sort_order?: number
          source_quality_weight?: number
          time_affinity?: NonNullable<Json>
          title: string
          updated_at?: string
        }
        Update: {
          accent_hsl?: string | null
          active?: boolean
          created_at?: string
          default_reason_label?: string | null
          description?: string | null
          energy_level?: string
          episode_ids?: string[]
          evergreen_weight?: number
          freshness_weight?: number
          id?: string
          is_indexable?: boolean
          mood?: string
          negative_title_patterns?: string[] | null
          negative_topic_hints?: string[]
          podcast_ids?: string[]
          positive_topic_hints?: string[]
          preferred_duration_max?: number | null
          preferred_duration_min?: number | null
          recommended_episode_count?: number
          seed_embedding?: string | null
          seed_query?: string | null
          short_description?: string | null
          slug?: string
          sort_order?: number
          source_quality_weight?: number
          time_affinity?: NonNullable<Json>
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      org_ai_review_jobs: {
        Row: {
          created_at: string
          error_message: string | null
          finished_at: string | null
          id: string
          input_snapshot: NonNullable<Json>
          organization_id: string
          output_snapshot: NonNullable<Json>
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          input_snapshot?: NonNullable<Json>
          organization_id: string
          output_snapshot?: NonNullable<Json>
          started_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          input_snapshot?: NonNullable<Json>
          organization_id?: string
          output_snapshot?: NonNullable<Json>
          started_at?: string | null
          status?: string
        }
        Relationships: []
      }
      organization_aliases: {
        Row: {
          alias: string
          confidence: number
          created_at: string
          id: string
          normalized_alias: string
          organization_id: string
          source: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          confidence?: number
          created_at?: string
          id?: string
          normalized_alias: string
          organization_id: string
          source?: string | null
          status?: string
        }
        Update: {
          alias?: string
          confidence?: number
          created_at?: string
          id?: string
          normalized_alias?: string
          organization_id?: string
          source?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_aliases_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_merge_log: {
        Row: {
          added_alias_ids: string[]
          dropped_map_rows: NonNullable<Json>
          dst_before: NonNullable<Json>
          dst_id: string
          id: string
          merged_at: string
          moved_alias_ids: string[]
          note: string | null
          src_before: NonNullable<Json>
          src_id: string
          src_map_rows: NonNullable<Json>
          undone_at: string | null
          upgraded_dst_map_ids: string[]
        }
        ComputedFields: never
        Insert: {
          added_alias_ids?: string[]
          dropped_map_rows?: NonNullable<Json>
          dst_before: NonNullable<Json>
          dst_id: string
          id?: string
          merged_at?: string
          moved_alias_ids?: string[]
          note?: string | null
          src_before: NonNullable<Json>
          src_id: string
          src_map_rows?: NonNullable<Json>
          undone_at?: string | null
          upgraded_dst_map_ids?: string[]
        }
        Update: {
          added_alias_ids?: string[]
          dropped_map_rows?: NonNullable<Json>
          dst_before?: NonNullable<Json>
          dst_id?: string
          id?: string
          merged_at?: string
          moved_alias_ids?: string[]
          note?: string | null
          src_before?: NonNullable<Json>
          src_id?: string
          src_map_rows?: NonNullable<Json>
          undone_at?: string | null
          upgraded_dst_map_ids?: string[]
        }
        Relationships: []
      }
      organization_quality_hold_log: {
        Row: {
          action: string
          before_state: NonNullable<Json>
          created_at: string
          evidence: NonNullable<Json>
          id: number
          organization_id: string
          reason: string
          run_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          before_state?: NonNullable<Json>
          created_at?: string
          evidence?: NonNullable<Json>
          id?: never
          organization_id: string
          reason: string
          run_id?: string | null
        }
        Update: {
          action?: string
          before_state?: NonNullable<Json>
          created_at?: string
          evidence?: NonNullable<Json>
          id?: never
          organization_id?: string
          reason?: string
          run_id?: string | null
        }
        Relationships: []
      }
      organizations: {
        Row: {
          ai_bio: string | null
          ai_bio_confidence: number
          ai_bio_generated_at: string | null
          ai_bio_model: string | null
          ai_bio_status: string
          ai_duplicate_of_organization_id: string | null
          ai_recommended_action: string | null
          ai_recommended_canonical_name: string | null
          ai_recommended_org_type: string | null
          ai_review_confidence: number
          ai_review_flags: string[]
          ai_review_model: string | null
          ai_review_score: number
          ai_review_sources: NonNullable<Json>
          ai_review_status: string
          ai_review_summary: string | null
          ai_reviewed_at: string | null
          astra_reviewed_at: string | null
          astra_verdict: Json | null
          browsable_reason: string | null
          country: string | null
          created_at: string
          distinct_podcast_count: number
          editorial_notes: string | null
          editorial_priority: boolean
          editorial_priority_level: number
          episode_count: number
          founded: string | null
          gated_episode_count: number
          gated_podcast_count: number
          headquarters: string | null
          id: string
          is_browsable_in_hub: boolean
          is_indexable: boolean
          is_podcast_internal: boolean
          is_public: boolean
          latest_episode_at: string | null
          logo_attribution: string | null
          logo_license: string | null
          logo_source: string | null
          logo_storage_path: string | null
          logo_url: string | null
          manually_seeded: boolean
          mention_count: number
          name: string
          normalized_name: string
          org_type: string
          podcast_count: number
          podcast_internal_reason: string | null
          political_color: string | null
          political_orientation: string | null
          primary_count: number
          quality_hold_at: string | null
          quality_hold_reason: string | null
          quality_hold_released_at: string | null
          sector: string | null
          short_description_hu: string | null
          slug: string
          source_podcast_ids: string[]
          ticker: string | null
          updated_at: string
          wiki_match_reason: string | null
          wiki_match_run_at: string | null
          wikidata_id: string | null
          wikipedia_description: string | null
          wikipedia_extract: string | null
          wikipedia_match_confidence: number
          wikipedia_match_evidence: NonNullable<Json>
          wikipedia_match_status: string
          wikipedia_title: string | null
          wikipedia_url: string | null
        }
        ComputedFields: never
        Insert: {
          ai_bio?: string | null
          ai_bio_confidence?: number
          ai_bio_generated_at?: string | null
          ai_bio_model?: string | null
          ai_bio_status?: string
          ai_duplicate_of_organization_id?: string | null
          ai_recommended_action?: string | null
          ai_recommended_canonical_name?: string | null
          ai_recommended_org_type?: string | null
          ai_review_confidence?: number
          ai_review_flags?: string[]
          ai_review_model?: string | null
          ai_review_score?: number
          ai_review_sources?: NonNullable<Json>
          ai_review_status?: string
          ai_review_summary?: string | null
          ai_reviewed_at?: string | null
          astra_reviewed_at?: string | null
          astra_verdict?: Json | null
          browsable_reason?: string | null
          country?: string | null
          created_at?: string
          distinct_podcast_count?: number
          editorial_notes?: string | null
          editorial_priority?: boolean
          editorial_priority_level?: number
          episode_count?: number
          founded?: string | null
          gated_episode_count?: number
          gated_podcast_count?: number
          headquarters?: string | null
          id?: string
          is_browsable_in_hub?: boolean
          is_indexable?: boolean
          is_podcast_internal?: boolean
          is_public?: boolean
          latest_episode_at?: string | null
          logo_attribution?: string | null
          logo_license?: string | null
          logo_source?: string | null
          logo_storage_path?: string | null
          logo_url?: string | null
          manually_seeded?: boolean
          mention_count?: number
          name: string
          normalized_name: string
          org_type?: string
          podcast_count?: number
          podcast_internal_reason?: string | null
          political_color?: string | null
          political_orientation?: string | null
          primary_count?: number
          quality_hold_at?: string | null
          quality_hold_reason?: string | null
          quality_hold_released_at?: string | null
          sector?: string | null
          short_description_hu?: string | null
          slug: string
          source_podcast_ids?: string[]
          ticker?: string | null
          updated_at?: string
          wiki_match_reason?: string | null
          wiki_match_run_at?: string | null
          wikidata_id?: string | null
          wikipedia_description?: string | null
          wikipedia_extract?: string | null
          wikipedia_match_confidence?: number
          wikipedia_match_evidence?: NonNullable<Json>
          wikipedia_match_status?: string
          wikipedia_title?: string | null
          wikipedia_url?: string | null
        }
        Update: {
          ai_bio?: string | null
          ai_bio_confidence?: number
          ai_bio_generated_at?: string | null
          ai_bio_model?: string | null
          ai_bio_status?: string
          ai_duplicate_of_organization_id?: string | null
          ai_recommended_action?: string | null
          ai_recommended_canonical_name?: string | null
          ai_recommended_org_type?: string | null
          ai_review_confidence?: number
          ai_review_flags?: string[]
          ai_review_model?: string | null
          ai_review_score?: number
          ai_review_sources?: NonNullable<Json>
          ai_review_status?: string
          ai_review_summary?: string | null
          ai_reviewed_at?: string | null
          astra_reviewed_at?: string | null
          astra_verdict?: Json | null
          browsable_reason?: string | null
          country?: string | null
          created_at?: string
          distinct_podcast_count?: number
          editorial_notes?: string | null
          editorial_priority?: boolean
          editorial_priority_level?: number
          episode_count?: number
          founded?: string | null
          gated_episode_count?: number
          gated_podcast_count?: number
          headquarters?: string | null
          id?: string
          is_browsable_in_hub?: boolean
          is_indexable?: boolean
          is_podcast_internal?: boolean
          is_public?: boolean
          latest_episode_at?: string | null
          logo_attribution?: string | null
          logo_license?: string | null
          logo_source?: string | null
          logo_storage_path?: string | null
          logo_url?: string | null
          manually_seeded?: boolean
          mention_count?: number
          name?: string
          normalized_name?: string
          org_type?: string
          podcast_count?: number
          podcast_internal_reason?: string | null
          political_color?: string | null
          political_orientation?: string | null
          primary_count?: number
          quality_hold_at?: string | null
          quality_hold_reason?: string | null
          quality_hold_released_at?: string | null
          sector?: string | null
          short_description_hu?: string | null
          slug?: string
          source_podcast_ids?: string[]
          ticker?: string | null
          updated_at?: string
          wiki_match_reason?: string | null
          wiki_match_run_at?: string | null
          wikidata_id?: string | null
          wikipedia_description?: string | null
          wikipedia_extract?: string | null
          wikipedia_match_confidence?: number
          wikipedia_match_evidence?: NonNullable<Json>
          wikipedia_match_status?: string
          wikipedia_title?: string | null
          wikipedia_url?: string | null
        }
        Relationships: []
      }
      page_events: {
        Row: {
          created_at: string
          dwell_ms: number | null
          full_url: string | null
          id: string
          is_bot: boolean | null
          path: string
          referrer: string | null
          session_id: string | null
          ua_browser: string | null
          ua_os: string | null
          user_id: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
          viewport_width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dwell_ms?: number | null
          full_url?: string | null
          id?: string
          is_bot?: boolean | null
          path: string
          referrer?: string | null
          session_id?: string | null
          ua_browser?: string | null
          ua_os?: string | null
          user_id?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          viewport_width?: number | null
        }
        Update: {
          created_at?: string
          dwell_ms?: number | null
          full_url?: string | null
          id?: string
          is_bot?: boolean | null
          path?: string
          referrer?: string | null
          session_id?: string | null
          ua_browser?: string | null
          ua_os?: string | null
          user_id?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
          viewport_width?: number | null
        }
        Relationships: []
      }
      people: {
        Row: {
          activated_at: string | null
          activation_reason: string | null
          activation_status: string
          ai_bio: string | null
          ai_bio_confidence: number
          ai_bio_generated_at: string | null
          ai_bio_model: string | null
          ai_bio_sources: NonNullable<Json>
          ai_bio_status: string
          ai_duplicate_of_person_id: string | null
          ai_recommended_action: string | null
          ai_recommended_canonical_name: string | null
          ai_recommended_slug: string | null
          ai_review_confidence: number | null
          ai_review_flags: string[]
          ai_review_model: string | null
          ai_review_score: number | null
          ai_review_sources: NonNullable<Json>
          ai_review_status: string
          ai_review_summary: string | null
          ai_reviewed_at: string | null
          astra_reviewed_at: string | null
          astra_verdict: Json | null
          avg_source_podcast_rank: number
          browsable_reason: string | null
          canonical_identity_key: string | null
          collision_risk_score: number
          collision_signals: NonNullable<Json>
          confidence: number
          created_at: string
          date_of_birth: string | null
          date_of_death: string | null
          disambiguation_context: string | null
          disambiguation_label: string | null
          distinct_podcast_count: number
          duplicate_candidate: boolean
          editorial_notes: string | null
          editorial_priority: boolean
          editorial_priority_level: number
          entity_type: string
          episode_count: number
          gated_episode_count: number
          gated_podcast_count: number
          guest_count: number
          has_archival_evidence: boolean
          host_count: number
          id: string
          identity_ambiguous: boolean
          identity_confidence: number
          identity_status: string
          image_attribution: string | null
          image_author: string | null
          image_checked_at: string | null
          image_license: string | null
          image_license_url: string | null
          image_original_url: string | null
          image_source: string | null
          image_status: string
          image_storage_path: string | null
          image_url: string | null
          is_browsable_in_people_hub: boolean
          is_deceased: boolean
          is_historical: boolean
          is_indexable: boolean
          is_living: boolean | null
          is_public: boolean
          is_topic_only: boolean
          latest_accepted_relevant_episode_at: string | null
          latest_episode_at: string | null
          manual_approval_status: string
          manual_approved: boolean
          manually_seeded: boolean
          mention_count: number
          mentioned_count: number
          name: string
          needs_human_review_identity: boolean
          normalized_name: string
          occupation_labels: string[]
          one_show_host: boolean
          overview_generated_at: string | null
          overview_sources: NonNullable<Json>
          overview_text: string | null
          page_summary_generated_at: string | null
          page_summary_hu: string | null
          participant_count: number
          people_hub_score: number
          persona: string
          podcast_count: number
          recent_relevant_episode_count_30d: number
          short_bio: string | null
          short_description_hu: string | null
          slug: string
          strong_mention_count: number
          subject_count: number
          topic_figure_origin: string | null
          topic_figure_seeded: boolean
          updated_at: string
          wiki_match_reason: string | null
          wiki_match_run_at: string | null
          wikidata_id: string | null
          wikipedia_description: string | null
          wikipedia_extract: string | null
          wikipedia_match_confidence: number
          wikipedia_match_evidence: NonNullable<Json>
          wikipedia_match_status: string
          wikipedia_title: string | null
          wikipedia_url: string | null
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          activation_reason?: string | null
          activation_status?: string
          ai_bio?: string | null
          ai_bio_confidence?: number
          ai_bio_generated_at?: string | null
          ai_bio_model?: string | null
          ai_bio_sources?: NonNullable<Json>
          ai_bio_status?: string
          ai_duplicate_of_person_id?: string | null
          ai_recommended_action?: string | null
          ai_recommended_canonical_name?: string | null
          ai_recommended_slug?: string | null
          ai_review_confidence?: number | null
          ai_review_flags?: string[]
          ai_review_model?: string | null
          ai_review_score?: number | null
          ai_review_sources?: NonNullable<Json>
          ai_review_status?: string
          ai_review_summary?: string | null
          ai_reviewed_at?: string | null
          astra_reviewed_at?: string | null
          astra_verdict?: Json | null
          avg_source_podcast_rank?: number
          browsable_reason?: string | null
          canonical_identity_key?: string | null
          collision_risk_score?: number
          collision_signals?: NonNullable<Json>
          confidence?: number
          created_at?: string
          date_of_birth?: string | null
          date_of_death?: string | null
          disambiguation_context?: string | null
          disambiguation_label?: string | null
          distinct_podcast_count?: number
          duplicate_candidate?: boolean
          editorial_notes?: string | null
          editorial_priority?: boolean
          editorial_priority_level?: number
          entity_type?: string
          episode_count?: number
          gated_episode_count?: number
          gated_podcast_count?: number
          guest_count?: number
          has_archival_evidence?: boolean
          host_count?: number
          id?: string
          identity_ambiguous?: boolean
          identity_confidence?: number
          identity_status?: string
          image_attribution?: string | null
          image_author?: string | null
          image_checked_at?: string | null
          image_license?: string | null
          image_license_url?: string | null
          image_original_url?: string | null
          image_source?: string | null
          image_status?: string
          image_storage_path?: string | null
          image_url?: string | null
          is_browsable_in_people_hub?: boolean
          is_deceased?: boolean
          is_historical?: boolean
          is_indexable?: boolean
          is_living?: boolean | null
          is_public?: boolean
          is_topic_only?: boolean
          latest_accepted_relevant_episode_at?: string | null
          latest_episode_at?: string | null
          manual_approval_status?: string
          manual_approved?: boolean
          manually_seeded?: boolean
          mention_count?: number
          mentioned_count?: number
          name: string
          needs_human_review_identity?: boolean
          normalized_name: string
          occupation_labels?: string[]
          one_show_host?: boolean
          overview_generated_at?: string | null
          overview_sources?: NonNullable<Json>
          overview_text?: string | null
          page_summary_generated_at?: string | null
          page_summary_hu?: string | null
          participant_count?: number
          people_hub_score?: number
          persona?: string
          podcast_count?: number
          recent_relevant_episode_count_30d?: number
          short_bio?: string | null
          short_description_hu?: string | null
          slug: string
          strong_mention_count?: number
          subject_count?: number
          topic_figure_origin?: string | null
          topic_figure_seeded?: boolean
          updated_at?: string
          wiki_match_reason?: string | null
          wiki_match_run_at?: string | null
          wikidata_id?: string | null
          wikipedia_description?: string | null
          wikipedia_extract?: string | null
          wikipedia_match_confidence?: number
          wikipedia_match_evidence?: NonNullable<Json>
          wikipedia_match_status?: string
          wikipedia_title?: string | null
          wikipedia_url?: string | null
        }
        Update: {
          activated_at?: string | null
          activation_reason?: string | null
          activation_status?: string
          ai_bio?: string | null
          ai_bio_confidence?: number
          ai_bio_generated_at?: string | null
          ai_bio_model?: string | null
          ai_bio_sources?: NonNullable<Json>
          ai_bio_status?: string
          ai_duplicate_of_person_id?: string | null
          ai_recommended_action?: string | null
          ai_recommended_canonical_name?: string | null
          ai_recommended_slug?: string | null
          ai_review_confidence?: number | null
          ai_review_flags?: string[]
          ai_review_model?: string | null
          ai_review_score?: number | null
          ai_review_sources?: NonNullable<Json>
          ai_review_status?: string
          ai_review_summary?: string | null
          ai_reviewed_at?: string | null
          astra_reviewed_at?: string | null
          astra_verdict?: Json | null
          avg_source_podcast_rank?: number
          browsable_reason?: string | null
          canonical_identity_key?: string | null
          collision_risk_score?: number
          collision_signals?: NonNullable<Json>
          confidence?: number
          created_at?: string
          date_of_birth?: string | null
          date_of_death?: string | null
          disambiguation_context?: string | null
          disambiguation_label?: string | null
          distinct_podcast_count?: number
          duplicate_candidate?: boolean
          editorial_notes?: string | null
          editorial_priority?: boolean
          editorial_priority_level?: number
          entity_type?: string
          episode_count?: number
          gated_episode_count?: number
          gated_podcast_count?: number
          guest_count?: number
          has_archival_evidence?: boolean
          host_count?: number
          id?: string
          identity_ambiguous?: boolean
          identity_confidence?: number
          identity_status?: string
          image_attribution?: string | null
          image_author?: string | null
          image_checked_at?: string | null
          image_license?: string | null
          image_license_url?: string | null
          image_original_url?: string | null
          image_source?: string | null
          image_status?: string
          image_storage_path?: string | null
          image_url?: string | null
          is_browsable_in_people_hub?: boolean
          is_deceased?: boolean
          is_historical?: boolean
          is_indexable?: boolean
          is_living?: boolean | null
          is_public?: boolean
          is_topic_only?: boolean
          latest_accepted_relevant_episode_at?: string | null
          latest_episode_at?: string | null
          manual_approval_status?: string
          manual_approved?: boolean
          manually_seeded?: boolean
          mention_count?: number
          mentioned_count?: number
          name?: string
          needs_human_review_identity?: boolean
          normalized_name?: string
          occupation_labels?: string[]
          one_show_host?: boolean
          overview_generated_at?: string | null
          overview_sources?: NonNullable<Json>
          overview_text?: string | null
          page_summary_generated_at?: string | null
          page_summary_hu?: string | null
          participant_count?: number
          people_hub_score?: number
          persona?: string
          podcast_count?: number
          recent_relevant_episode_count_30d?: number
          short_bio?: string | null
          short_description_hu?: string | null
          slug?: string
          strong_mention_count?: number
          subject_count?: number
          topic_figure_origin?: string | null
          topic_figure_seeded?: boolean
          updated_at?: string
          wiki_match_reason?: string | null
          wiki_match_run_at?: string | null
          wikidata_id?: string | null
          wikipedia_description?: string | null
          wikipedia_extract?: string | null
          wikipedia_match_confidence?: number
          wikipedia_match_evidence?: NonNullable<Json>
          wikipedia_match_status?: string
          wikipedia_title?: string | null
          wikipedia_url?: string | null
        }
        Relationships: []
      }
      person_ai_review_jobs: {
        Row: {
          attempt_count: number
          created_at: string
          error_message: string | null
          finished_at: string | null
          id: string
          input_snapshot: NonNullable<Json>
          output_snapshot: NonNullable<Json>
          person_id: string
          priority: number
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          input_snapshot?: NonNullable<Json>
          output_snapshot?: NonNullable<Json>
          person_id: string
          priority?: number
          started_at?: string | null
          status?: string
        }
        Update: {
          attempt_count?: number
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          input_snapshot?: NonNullable<Json>
          output_snapshot?: NonNullable<Json>
          person_id?: string
          priority?: number
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_ai_review_jobs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      person_aliases: {
        Row: {
          alias: string
          confidence: number
          created_at: string
          id: string
          normalized_alias: string
          person_id: string
          review_reason: string | null
          reviewed_at: string | null
          scope: string
          scope_episode_id: string | null
          scope_podcast_id: string | null
          source: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          confidence?: number
          created_at?: string
          id?: string
          normalized_alias: string
          person_id: string
          review_reason?: string | null
          reviewed_at?: string | null
          scope?: string
          scope_episode_id?: string | null
          scope_podcast_id?: string | null
          source?: string | null
          status?: string
        }
        Update: {
          alias?: string
          confidence?: number
          created_at?: string
          id?: string
          normalized_alias?: string
          person_id?: string
          review_reason?: string | null
          reviewed_at?: string | null
          scope?: string
          scope_episode_id?: string | null
          scope_podcast_id?: string | null
          source?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      person_blind_benchmark_items: {
        Row: {
          cost_usd: number
          episode_id: string
          error: string | null
          input: NonNullable<Json>
          job_id: string
          raw_result: Json | null
          status: string
          validated_result: Json | null
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number
          episode_id: string
          error?: string | null
          input: NonNullable<Json>
          job_id: string
          raw_result?: Json | null
          status?: string
          validated_result?: Json | null
        }
        Update: {
          cost_usd?: number
          episode_id?: string
          error?: string | null
          input?: NonNullable<Json>
          job_id?: string
          raw_result?: Json | null
          status?: string
          validated_result?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "person_blind_benchmark_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "person_blind_benchmark_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      person_blind_benchmark_jobs: {
        Row: {
          actual_cost_usd: number
          created_at: string
          id: string
          lease_token: string | null
          lease_until: string | null
          openai_batch_id: string | null
          openai_input_file_id: string | null
          repair_run_id: string
          reserved_cost_usd: number
          status: string
        }
        ComputedFields: never
        Insert: {
          actual_cost_usd?: number
          created_at?: string
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          openai_batch_id?: string | null
          openai_input_file_id?: string | null
          repair_run_id: string
          reserved_cost_usd?: number
          status?: string
        }
        Update: {
          actual_cost_usd?: number
          created_at?: string
          id?: string
          lease_token?: string | null
          lease_until?: string | null
          openai_batch_id?: string | null
          openai_input_file_id?: string | null
          repair_run_id?: string
          reserved_cost_usd?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_blind_benchmark_jobs_repair_run_id_fkey"
            columns: ["repair_run_id"]
            isOneToOne: false
            referencedRelation: "person_identity_repair_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      person_common_surname_watchlist: {
        Row: {
          created_at: string
          normalized: string
          reason: string | null
          surname: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          normalized: string
          reason?: string | null
          surname: string
        }
        Update: {
          created_at?: string
          normalized?: string
          reason?: string | null
          surname?: string
        }
        Relationships: []
      }
      person_credit_policy_repairs: {
        Row: {
          before_functions: NonNullable<Json>
          before_rules: NonNullable<Json>
          completed_at: string | null
          created_at: string
          id: string
          reason: string
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          before_functions: NonNullable<Json>
          before_rules: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          id?: string
          reason: string
          summary?: NonNullable<Json>
        }
        Update: {
          before_functions?: NonNullable<Json>
          before_rules?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          id?: string
          reason?: string
          summary?: NonNullable<Json>
        }
        Relationships: []
      }
      person_enrichment_jobs: {
        Row: {
          created_at: string
          error_message: string | null
          finished_at: string | null
          id: string
          input_snapshot: NonNullable<Json>
          job_type: string
          output_snapshot: NonNullable<Json>
          person_id: string
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          input_snapshot?: NonNullable<Json>
          job_type: string
          output_snapshot?: NonNullable<Json>
          person_id: string
          started_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          input_snapshot?: NonNullable<Json>
          job_type?: string
          output_snapshot?: NonNullable<Json>
          person_id?: string
          started_at?: string | null
          status?: string
        }
        Relationships: []
      }
      person_episode_credit_resolutions: {
        Row: {
          before_disposition: Json | null
          before_mentions: NonNullable<Json>
          created_at: string
          credit_quote: string | null
          episode_id: string
          id: number
          outcome: string
          person_id: string
          rule_id: string
          rule_version: string
          undo_reason: string | null
          undone_at: string | null
        }
        ComputedFields: never
        Insert: {
          before_disposition?: Json | null
          before_mentions?: NonNullable<Json>
          created_at?: string
          credit_quote?: string | null
          episode_id: string
          id?: number
          outcome: string
          person_id: string
          rule_id: string
          rule_version: string
          undo_reason?: string | null
          undone_at?: string | null
        }
        Update: {
          before_disposition?: Json | null
          before_mentions?: NonNullable<Json>
          created_at?: string
          credit_quote?: string | null
          episode_id?: string
          id?: number
          outcome?: string
          person_id?: string
          rule_id?: string
          rule_version?: string
          undo_reason?: string | null
          undone_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "person_episode_credit_resolutions_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "person_episode_credit_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      person_episode_credit_rules: {
        Row: {
          active: boolean
          anchor_person_ids: string[]
          correct_feed_credits: boolean
          created_at: string
          credit_pattern: string
          credit_role: string
          feed_credit_person_ids: string[]
          id: string
          match_action: string
          notes: string | null
          owner_confirmed: boolean
          podcast_id: string
          provenance: string
          rule_key: string
          source_field: string
          source_hash: string
          source_quote: string
          source_url: string
          title_pattern: string | null
          verified_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          anchor_person_ids?: string[]
          correct_feed_credits?: boolean
          created_at?: string
          credit_pattern: string
          credit_role: string
          feed_credit_person_ids?: string[]
          id?: string
          match_action?: string
          notes?: string | null
          owner_confirmed?: boolean
          podcast_id: string
          provenance: string
          rule_key: string
          source_field?: string
          source_hash: string
          source_quote: string
          source_url: string
          title_pattern?: string | null
          verified_at?: string
          version?: string
        }
        Update: {
          active?: boolean
          anchor_person_ids?: string[]
          correct_feed_credits?: boolean
          created_at?: string
          credit_pattern?: string
          credit_role?: string
          feed_credit_person_ids?: string[]
          id?: string
          match_action?: string
          notes?: string | null
          owner_confirmed?: boolean
          podcast_id?: string
          provenance?: string
          rule_key?: string
          source_field?: string
          source_hash?: string
          source_quote?: string
          source_url?: string
          title_pattern?: string | null
          verified_at?: string
          version?: string
        }
        Relationships: []
      }
      person_episode_mentions: {
        Row: {
          ai_evidence_phrases: string[]
          ai_identity_match: string | null
          ai_judged_at: string | null
          ai_model: string | null
          ai_reason: string | null
          confidence: number
          created_at: string
          episode_id: string
          evidence: string | null
          final_relevance_score: number | null
          id: string
          mention_type: string
          person_id: string
          podcast_id: string
          relevance_status: string
          role_confidence: number | null
          role_reason: string | null
          role_type: string | null
          source: string | null
          source_evidence: NonNullable<Json>
          validation_source: string | null
        }
        ComputedFields: never
        Insert: {
          ai_evidence_phrases?: string[]
          ai_identity_match?: string | null
          ai_judged_at?: string | null
          ai_model?: string | null
          ai_reason?: string | null
          confidence?: number
          created_at?: string
          episode_id: string
          evidence?: string | null
          final_relevance_score?: number | null
          id?: string
          mention_type?: string
          person_id: string
          podcast_id: string
          relevance_status?: string
          role_confidence?: number | null
          role_reason?: string | null
          role_type?: string | null
          source?: string | null
          source_evidence?: NonNullable<Json>
          validation_source?: string | null
        }
        Update: {
          ai_evidence_phrases?: string[]
          ai_identity_match?: string | null
          ai_judged_at?: string | null
          ai_model?: string | null
          ai_reason?: string | null
          confidence?: number
          created_at?: string
          episode_id?: string
          evidence?: string | null
          final_relevance_score?: number | null
          id?: string
          mention_type?: string
          person_id?: string
          podcast_id?: string
          relevance_status?: string
          role_confidence?: number | null
          role_reason?: string | null
          role_type?: string | null
          source?: string | null
          source_evidence?: NonNullable<Json>
          validation_source?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "person_episode_mentions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      person_evidence_gate_runs: {
        Row: {
          created_at: string
          id: number
          metrics: NonNullable<Json>
          passed_models: string[]
          policy_version: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          metrics?: NonNullable<Json>
          passed_models?: string[]
          policy_version: string
          status: string
        }
        Update: {
          created_at?: string
          id?: number
          metrics?: NonNullable<Json>
          passed_models?: string[]
          policy_version?: string
          status?: string
        }
        Relationships: []
      }
      person_evidence_items: {
        Row: {
          attempt: number
          cached_tokens: number | null
          cost_usd: number
          created_at: string
          custom_id: string
          decision: Json | null
          error: string | null
          id: string
          input_tokens: number | null
          job_id: string | null
          model: string
          output_tokens: number | null
          pack_id: string
          status: string
          updated_at: string
          verdict: string | null
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          cached_tokens?: number | null
          cost_usd?: number
          created_at?: string
          custom_id: string
          decision?: Json | null
          error?: string | null
          id?: string
          input_tokens?: number | null
          job_id?: string | null
          model: string
          output_tokens?: number | null
          pack_id: string
          status?: string
          updated_at?: string
          verdict?: string | null
        }
        Update: {
          attempt?: number
          cached_tokens?: number | null
          cost_usd?: number
          created_at?: string
          custom_id?: string
          decision?: Json | null
          error?: string | null
          id?: string
          input_tokens?: number | null
          job_id?: string | null
          model?: string
          output_tokens?: number | null
          pack_id?: string
          status?: string
          updated_at?: string
          verdict?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "person_evidence_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "person_evidence_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_evidence_items_pack_id_fkey"
            columns: ["pack_id"]
            isOneToOne: false
            referencedRelation: "person_evidence_packs"
            referencedColumns: ["id"]
          },
        ]
      }
      person_evidence_jobs: {
        Row: {
          actual_cost_usd: number
          completed_at: string | null
          created_at: string
          id: string
          ingested_at: string | null
          lane: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          meta: NonNullable<Json>
          model: string
          openai_batch_id: string | null
          openai_error_file_id: string | null
          openai_input_file_id: string | null
          openai_output_file_id: string | null
          policy_version: string
          request_count: number
          request_counts: Json | null
          reserved_cost_usd: number
          status: string
          submitted_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_cost_usd?: number
          completed_at?: string | null
          created_at?: string
          id?: string
          ingested_at?: string | null
          lane: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          meta?: NonNullable<Json>
          model: string
          openai_batch_id?: string | null
          openai_error_file_id?: string | null
          openai_input_file_id?: string | null
          openai_output_file_id?: string | null
          policy_version: string
          request_count?: number
          request_counts?: Json | null
          reserved_cost_usd?: number
          status?: string
          submitted_at?: string | null
          updated_at?: string
        }
        Update: {
          actual_cost_usd?: number
          completed_at?: string | null
          created_at?: string
          id?: string
          ingested_at?: string | null
          lane?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          meta?: NonNullable<Json>
          model?: string
          openai_batch_id?: string | null
          openai_error_file_id?: string | null
          openai_input_file_id?: string | null
          openai_output_file_id?: string | null
          policy_version?: string
          request_count?: number
          request_counts?: Json | null
          reserved_cost_usd?: number
          status?: string
          submitted_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      person_evidence_packs: {
        Row: {
          created_at: string
          episode_id: string
          fingerprint: string
          id: string
          identity_risk: boolean
          pack: NonNullable<Json>
          person_id: string
          policy_version: string
          precheck: string | null
          stratum: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id: string
          fingerprint: string
          id?: string
          identity_risk?: boolean
          pack: NonNullable<Json>
          person_id: string
          policy_version: string
          precheck?: string | null
          stratum?: string | null
        }
        Update: {
          created_at?: string
          episode_id?: string
          fingerprint?: string
          id?: string
          identity_risk?: boolean
          pack?: NonNullable<Json>
          person_id?: string
          policy_version?: string
          precheck?: string | null
          stratum?: string | null
        }
        Relationships: []
      }
      person_evidence_references: {
        Row: {
          created_at: string
          episode_id: string
          label_role: string
          labeled_by: string
          notes: string | null
          person_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id: string
          label_role: string
          labeled_by: string
          notes?: string | null
          person_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          episode_id?: string
          label_role?: string
          labeled_by?: string
          notes?: string | null
          person_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      person_evidence_sample: {
        Row: {
          created_at: string
          episode_id: string
          person_id: string
          policy_version: string
          rank: number
          stratum: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id: string
          person_id: string
          policy_version: string
          rank: number
          stratum: string
        }
        Update: {
          created_at?: string
          episode_id?: string
          person_id?: string
          policy_version?: string
          rank?: number
          stratum?: string
        }
        Relationships: []
      }
      person_external_sources: {
        Row: {
          ai_cost: number
          attempt_count: number
          content_length: number | null
          created_at: string
          episode_id: string | null
          error: string | null
          firecrawl_cost: number
          http_status: number | null
          id: string
          last_attempt_at: string | null
          name_match_model: string | null
          name_match_reason: string | null
          name_match_score: number | null
          person_id: string
          podcast_id: string | null
          scraped_at: string | null
          scraped_text: string | null
          scraped_title: string | null
          source_domain: string | null
          source_type: string
          source_url: string
          status: string
          trust_score: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_cost?: number
          attempt_count?: number
          content_length?: number | null
          created_at?: string
          episode_id?: string | null
          error?: string | null
          firecrawl_cost?: number
          http_status?: number | null
          id?: string
          last_attempt_at?: string | null
          name_match_model?: string | null
          name_match_reason?: string | null
          name_match_score?: number | null
          person_id: string
          podcast_id?: string | null
          scraped_at?: string | null
          scraped_text?: string | null
          scraped_title?: string | null
          source_domain?: string | null
          source_type: string
          source_url: string
          status?: string
          trust_score?: number
          updated_at?: string
        }
        Update: {
          ai_cost?: number
          attempt_count?: number
          content_length?: number | null
          created_at?: string
          episode_id?: string | null
          error?: string | null
          firecrawl_cost?: number
          http_status?: number | null
          id?: string
          last_attempt_at?: string | null
          name_match_model?: string | null
          name_match_reason?: string | null
          name_match_score?: number | null
          person_id?: string
          podcast_id?: string | null
          scraped_at?: string | null
          scraped_text?: string | null
          scraped_title?: string | null
          source_domain?: string | null
          source_type?: string
          source_url?: string
          status?: string
          trust_score?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_external_sources_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_external_sources_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_external_sources_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_external_sources_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_external_sources_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_external_sources_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_external_sources_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_external_sources_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_external_sources_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_external_sources_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_external_sources_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_external_sources_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      person_extractor_episode_inputs: {
        Row: {
          episode_id: string
          input_fp: string
          processed_at: string
        }
        ComputedFields: never
        Insert: {
          episode_id: string
          input_fp: string
          processed_at?: string
        }
        Update: {
          episode_id?: string
          input_fp?: string
          processed_at?: string
        }
        Relationships: []
      }
      person_faqs: {
        Row: {
          answer: string
          generated_at: string
          id: string
          model: string | null
          person_id: string
          position: number
          question: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          generated_at?: string
          id?: string
          model?: string | null
          person_id: string
          position?: number
          question: string
        }
        Update: {
          answer?: string
          generated_at?: string
          id?: string
          model?: string | null
          person_id?: string
          position?: number
          question?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_faqs_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      person_host_rule_resolutions: {
        Row: {
          before_disposition: Json | null
          before_mentions: NonNullable<Json>
          canonical_person_id: string
          created_at: string
          episode_id: string
          person_id: string
          provenance: string
          rule_id: string
        }
        ComputedFields: never
        Insert: {
          before_disposition?: Json | null
          before_mentions: NonNullable<Json>
          canonical_person_id: string
          created_at?: string
          episode_id: string
          person_id: string
          provenance?: string
          rule_id: string
        }
        Update: {
          before_disposition?: Json | null
          before_mentions?: NonNullable<Json>
          canonical_person_id?: string
          created_at?: string
          episode_id?: string
          person_id?: string
          provenance?: string
          rule_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rule_resolutions_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "person_host_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      person_host_rules: {
        Row: {
          active: boolean
          canonical_person_id: string
          created_at: string
          id: string
          notes: string | null
          owner_confirmed: boolean
          person_id: string
          podcast_id: string
          provenance: string
          role_type: string
          rule_key: string
          source_hash: string | null
          source_quote: string
          source_url: string
          title_pattern: string | null
          valid_from: string | null
          valid_scope: string
          valid_until: string | null
          verified_at: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          canonical_person_id: string
          created_at?: string
          id?: string
          notes?: string | null
          owner_confirmed?: boolean
          person_id: string
          podcast_id: string
          provenance: string
          role_type?: string
          rule_key: string
          source_hash?: string | null
          source_quote: string
          source_url: string
          title_pattern?: string | null
          valid_from?: string | null
          valid_scope?: string
          valid_until?: string | null
          verified_at?: string | null
          version?: string
        }
        Update: {
          active?: boolean
          canonical_person_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          owner_confirmed?: boolean
          person_id?: string
          podcast_id?: string
          provenance?: string
          role_type?: string
          rule_key?: string
          source_hash?: string | null
          source_quote?: string
          source_url?: string
          title_pattern?: string | null
          valid_from?: string | null
          valid_scope?: string
          valid_until?: string | null
          verified_at?: string | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      person_identity_merge_rules: {
        Row: {
          active: boolean
          canonical_person_id: string
          created_at: string
          evidence: string
          run_id: string
          source_person_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          canonical_person_id: string
          created_at?: string
          evidence: string
          run_id: string
          source_person_id: string
          version?: string
        }
        Update: {
          active?: boolean
          canonical_person_id?: string
          created_at?: string
          evidence?: string
          run_id?: string
          source_person_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_canonical_person_id_fkey"
            columns: ["canonical_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "person_identity_repair_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_merge_rules_source_person_id_fkey"
            columns: ["source_person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      person_identity_repair_backup: {
        Row: {
          id: number
          row_data: NonNullable<Json>
          run_id: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          id?: never
          row_data: NonNullable<Json>
          run_id: string
          table_name: string
        }
        Update: {
          id?: never
          row_data?: NonNullable<Json>
          run_id?: string
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_identity_repair_backup_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "person_identity_repair_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      person_identity_repair_events: {
        Row: {
          canonical_person_id: string | null
          created_at: string
          id: number
          incoming: Json | null
          kind: string
          retained: Json | null
          source_person_id: string | null
          table_name: string | null
        }
        ComputedFields: never
        Insert: {
          canonical_person_id?: string | null
          created_at?: string
          id?: never
          incoming?: Json | null
          kind: string
          retained?: Json | null
          source_person_id?: string | null
          table_name?: string | null
        }
        Update: {
          canonical_person_id?: string | null
          created_at?: string
          id?: never
          incoming?: Json | null
          kind?: string
          retained?: Json | null
          source_person_id?: string | null
          table_name?: string | null
        }
        Relationships: []
      }
      person_identity_repair_runs: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          summary: NonNullable<Json>
          version: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          summary?: NonNullable<Json>
          version: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          summary?: NonNullable<Json>
          version?: string
        }
        Relationships: []
      }
      person_identity_separation_rules: {
        Row: {
          other_person_id: string
          person_id: string
          reason: string
          run_id: string
        }
        ComputedFields: never
        Insert: {
          other_person_id: string
          person_id: string
          reason: string
          run_id: string
        }
        Update: {
          other_person_id?: string
          person_id?: string
          reason?: string
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_other_person_id_fkey"
            columns: ["other_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_identity_separation_rules_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "person_identity_repair_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      person_name_matching_revisions: {
        Row: {
          created_at: string
          previous_definitions: NonNullable<Json>
          run_id: string
          summary: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          previous_definitions: NonNullable<Json>
          run_id: string
          summary?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          previous_definitions?: NonNullable<Json>
          run_id?: string
          summary?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "person_name_matching_revisions_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: true
            referencedRelation: "person_identity_repair_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      person_name_variant_forms: {
        Row: {
          normalized_form: string
          rule_id: string
        }
        ComputedFields: never
        Insert: {
          normalized_form: string
          rule_id: string
        }
        Update: {
          normalized_form?: string
          rule_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_name_variant_forms_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "person_name_variant_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      person_name_variant_rules: {
        Row: {
          active: boolean
          base_name: string
          created_at: string
          evidence: string
          id: string
          person_id: string
          run_id: string
          scope: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          base_name: string
          created_at?: string
          evidence: string
          id?: string
          person_id: string
          run_id: string
          scope: string
        }
        Update: {
          active?: boolean
          base_name?: string
          created_at?: string
          evidence?: string
          id?: string
          person_id?: string
          run_id?: string
          scope?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_name_variant_rules_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "person_identity_repair_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      person_nonperson_rules_v1: {
        Row: {
          active: boolean
          entity_kind: string
          exact_name: string
          explanation: string
          organization_id: string | null
          person_id: string
          publisher_context: NonNullable<Json>
          run_id: string
          source_hash: string
          source_quote: string
          source_url: string
          verified_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          entity_kind: string
          exact_name: string
          explanation: string
          organization_id?: string | null
          person_id: string
          publisher_context: NonNullable<Json>
          run_id: string
          source_hash: string
          source_quote: string
          source_url: string
          verified_at?: string
          version: string
        }
        Update: {
          active?: boolean
          entity_kind?: string
          exact_name?: string
          explanation?: string
          organization_id?: string | null
          person_id?: string
          publisher_context?: NonNullable<Json>
          run_id?: string
          source_hash?: string
          source_quote?: string
          source_url?: string
          verified_at?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: true
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_nonperson_rules_v1_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "person_identity_repair_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      person_openai_batch_candidate_pool: {
        Row: {
          episode_id: string
          is_public_person: boolean
          person_id: string
          published_at: string | null
          refreshed_at: string
        }
        ComputedFields: never
        Insert: {
          episode_id: string
          is_public_person?: boolean
          person_id: string
          published_at?: string | null
          refreshed_at?: string
        }
        Update: {
          episode_id?: string
          is_public_person?: boolean
          person_id?: string
          published_at?: string | null
          refreshed_at?: string
        }
        Relationships: []
      }
      person_pair_disposition_log: {
        Row: {
          changed_at: string
          episode_id: string
          id: number
          new: NonNullable<Json>
          old: NonNullable<Json>
          person_id: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          episode_id: string
          id?: number
          new: NonNullable<Json>
          old: NonNullable<Json>
          person_id: string
        }
        Update: {
          changed_at?: string
          episode_id?: string
          id?: number
          new?: NonNullable<Json>
          old?: NonNullable<Json>
          person_id?: string
        }
        Relationships: []
      }
      person_pair_dispositions: {
        Row: {
          created_at: string
          decided_by: string
          detail: NonNullable<Json>
          disposition: string
          episode_id: string
          person_id: string
          policy_version: string
          reason_code: string
          reopen_on_source_change: boolean
          source_fingerprint: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_by: string
          detail?: NonNullable<Json>
          disposition: string
          episode_id: string
          person_id: string
          policy_version: string
          reason_code: string
          reopen_on_source_change?: boolean
          source_fingerprint?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_by?: string
          detail?: NonNullable<Json>
          disposition?: string
          episode_id?: string
          person_id?: string
          policy_version?: string
          reason_code?: string
          reopen_on_source_change?: boolean
          source_fingerprint?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      person_pair_lane_audit: {
        Row: {
          action: string
          after_state: Json | null
          before_state: Json | null
          created_at: string
          episode_id: string
          evidence: NonNullable<Json>
          id: number
          lane: string
          mention_id: string | null
          person_id: string
          rule_version: string
          undone_at: string | null
          undone_by: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          episode_id: string
          evidence?: NonNullable<Json>
          id?: number
          lane: string
          mention_id?: string | null
          person_id: string
          rule_version: string
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          action?: string
          after_state?: Json | null
          before_state?: Json | null
          created_at?: string
          episode_id?: string
          evidence?: NonNullable<Json>
          id?: number
          lane?: string
          mention_id?: string | null
          person_id?: string
          rule_version?: string
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: []
      }
      person_podcast_map: {
        Row: {
          confidence: number
          created_at: string
          episode_count: number
          id: string
          latest_episode_at: string | null
          person_id: string
          podcast_id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          episode_count?: number
          id?: string
          latest_episode_at?: string | null
          person_id: string
          podcast_id: string
          role?: string
        }
        Update: {
          confidence?: number
          created_at?: string
          episode_count?: number
          id?: string
          latest_episode_at?: string | null
          person_id?: string
          podcast_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_podcast_map_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_podcast_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_podcast_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_podcast_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_podcast_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_podcast_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_podcast_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      person_relevance_batch_audit: {
        Row: {
          after: NonNullable<Json>
          applied_at: string
          before: NonNullable<Json>
          id: number
          item_id: string
          job_id: string
          mention_id: string
          rollback_note: string | null
          rolled_back_at: string | null
        }
        ComputedFields: never
        Insert: {
          after: NonNullable<Json>
          applied_at?: string
          before: NonNullable<Json>
          id?: number
          item_id: string
          job_id: string
          mention_id: string
          rollback_note?: string | null
          rolled_back_at?: string | null
        }
        Update: {
          after?: NonNullable<Json>
          applied_at?: string
          before?: NonNullable<Json>
          id?: number
          item_id?: string
          job_id?: string
          mention_id?: string
          rollback_note?: string | null
          rolled_back_at?: string | null
        }
        Relationships: []
      }
      person_relevance_batch_items: {
        Row: {
          applied_at: string | null
          attempt: number
          cached_tokens: number | null
          cost_usd: number | null
          created_at: string
          custom_id: string
          decision: Json | null
          episode_id: string
          error: string | null
          escalate: boolean
          final_status: string | null
          id: string
          identity_risk: boolean
          input_tokens: number | null
          job_id: string
          output_tokens: number | null
          person_id: string
          prior_item_id: string | null
          prompt_version: string
          source_hash: string
          status: string
          tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          attempt?: number
          cached_tokens?: number | null
          cost_usd?: number | null
          created_at?: string
          custom_id: string
          decision?: Json | null
          episode_id: string
          error?: string | null
          escalate?: boolean
          final_status?: string | null
          id?: string
          identity_risk?: boolean
          input_tokens?: number | null
          job_id: string
          output_tokens?: number | null
          person_id: string
          prior_item_id?: string | null
          prompt_version: string
          source_hash: string
          status?: string
          tier: string
          updated_at?: string
        }
        Update: {
          applied_at?: string | null
          attempt?: number
          cached_tokens?: number | null
          cost_usd?: number | null
          created_at?: string
          custom_id?: string
          decision?: Json | null
          episode_id?: string
          error?: string | null
          escalate?: boolean
          final_status?: string | null
          id?: string
          identity_risk?: boolean
          input_tokens?: number | null
          job_id?: string
          output_tokens?: number | null
          person_id?: string
          prior_item_id?: string | null
          prompt_version?: string
          source_hash?: string
          status?: string
          tier?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_relevance_batch_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "person_relevance_batch_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      person_relevance_batch_jobs: {
        Row: {
          actual_cost_usd: number
          completed_at: string | null
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          ingested_at: string | null
          input_bytes: number
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          meta: NonNullable<Json>
          model: string
          openai_batch_id: string | null
          openai_error_file_id: string | null
          openai_input_file_id: string | null
          openai_output_file_id: string | null
          prompt_version: string
          request_count: number
          request_counts: Json | null
          reserved_cost_usd: number
          rolled_back_at: string | null
          status: string
          submitted_at: string | null
          tier: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_cost_usd?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          ingested_at?: string | null
          input_bytes?: number
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          meta?: NonNullable<Json>
          model: string
          openai_batch_id?: string | null
          openai_error_file_id?: string | null
          openai_input_file_id?: string | null
          openai_output_file_id?: string | null
          prompt_version: string
          request_count?: number
          request_counts?: Json | null
          reserved_cost_usd?: number
          rolled_back_at?: string | null
          status?: string
          submitted_at?: string | null
          tier?: string
          updated_at?: string
        }
        Update: {
          actual_cost_usd?: number
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          ingested_at?: string | null
          input_bytes?: number
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          meta?: NonNullable<Json>
          model?: string
          openai_batch_id?: string | null
          openai_error_file_id?: string | null
          openai_input_file_id?: string | null
          openai_output_file_id?: string | null
          prompt_version?: string
          request_count?: number
          request_counts?: Json | null
          reserved_cost_usd?: number
          rolled_back_at?: string | null
          status?: string
          submitted_at?: string | null
          tier?: string
          updated_at?: string
        }
        Relationships: []
      }
      person_relevance_goldens: {
        Row: {
          created_at: string
          episode_id: string
          id: string
          label_identity: string | null
          label_mention_type: string | null
          label_status: string
          labeled_by: string | null
          notes: string | null
          person_id: string
          source_hash: string | null
          stratum: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id: string
          id?: string
          label_identity?: string | null
          label_mention_type?: string | null
          label_status: string
          labeled_by?: string | null
          notes?: string | null
          person_id: string
          source_hash?: string | null
          stratum?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          episode_id?: string
          id?: string
          label_identity?: string | null
          label_mention_type?: string | null
          label_status?: string
          labeled_by?: string | null
          notes?: string | null
          person_id?: string
          source_hash?: string | null
          stratum?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      person_relevance_spend_receipts: {
        Row: {
          cost_usd: number
          created_at: string
          gateway_source_hash: string
          id: string
        }
        ComputedFields: never
        Insert: {
          cost_usd: number
          created_at?: string
          gateway_source_hash: string
          id: string
        }
        Update: {
          cost_usd?: number
          created_at?: string
          gateway_source_hash?: string
          id?: string
        }
        Relationships: []
      }
      person_relevance_work: {
        Row: {
          cached_decision: Json | null
          cached_hash: string | null
          claim_token: string
          episode_id: string
          lease_until: string
          model_used: string | null
          person_id: string
          source_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cached_decision?: Json | null
          cached_hash?: string | null
          claim_token: string
          episode_id: string
          lease_until: string
          model_used?: string | null
          person_id: string
          source_hash: string
          updated_at?: string
        }
        Update: {
          cached_decision?: Json | null
          cached_hash?: string | null
          claim_token?: string
          episode_id?: string
          lease_until?: string
          model_used?: string | null
          person_id?: string
          source_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_relevance_work_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_relevance_work_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_relevance_work_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_relevance_work_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_relevance_work_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_relevance_work_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      person_role_label_results: {
        Row: {
          checked_at: string
          detail: NonNullable<Json>
          episode_id: string
          outcome: string
          person_id: string
          rule_version: string
          source_hash: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          detail?: NonNullable<Json>
          episode_id: string
          outcome: string
          person_id: string
          rule_version: string
          source_hash: string
        }
        Update: {
          checked_at?: string
          detail?: NonNullable<Json>
          episode_id?: string
          outcome?: string
          person_id?: string
          rule_version?: string
          source_hash?: string
        }
        Relationships: []
      }
      person_show_credits: {
        Row: {
          created_at: string
          credit_kind: string
          episode_pairs: number
          episode_text_pairs: number
          person_id: string
          podcast_id: string
          rule_version: string
          show_confirmed: boolean
          show_quote: string | null
          source_field: string
          source_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credit_kind: string
          episode_pairs?: number
          episode_text_pairs?: number
          person_id: string
          podcast_id: string
          rule_version: string
          show_confirmed?: boolean
          show_quote?: string | null
          source_field: string
          source_hash: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          credit_kind?: string
          episode_pairs?: number
          episode_text_pairs?: number
          person_id?: string
          podcast_id?: string
          rule_version?: string
          show_confirmed?: boolean
          show_quote?: string | null
          source_field?: string
          source_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_show_credits_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_show_credits_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_show_credits_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_show_credits_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_show_credits_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_show_credits_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_show_credits_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      person_source_lane_leases: {
        Row: {
          lane: string
          lease_until: string | null
          token: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          lane: string
          lease_until?: string | null
          token?: string | null
          updated_at?: string
        }
        Update: {
          lane?: string
          lease_until?: string | null
          token?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      pi_dump_imports: {
        Row: {
          auto_added: number
          candidates_accepted: number
          candidates_rejected: number
          created_at: string
          failed_rss_tests: number
          feeds_received: number
          feeds_scanned: number
          hidden_low_rank: number
          id: string
          notes: NonNullable<Json>
          queued: number
          skipped_duplicates: number
          snapshot_date: string | null
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_added?: number
          candidates_accepted?: number
          candidates_rejected?: number
          created_at?: string
          failed_rss_tests?: number
          feeds_received?: number
          feeds_scanned?: number
          hidden_low_rank?: number
          id?: string
          notes?: NonNullable<Json>
          queued?: number
          skipped_duplicates?: number
          snapshot_date?: string | null
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          auto_added?: number
          candidates_accepted?: number
          candidates_rejected?: number
          created_at?: string
          failed_rss_tests?: number
          feeds_received?: number
          feeds_scanned?: number
          hidden_low_rank?: number
          id?: string
          notes?: NonNullable<Json>
          queued?: number
          skipped_duplicates?: number
          snapshot_date?: string | null
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      pi_feed_staging: {
        Row: {
          ai_active_signal: string | null
          ai_confidence: number | null
          ai_decision: string | null
          ai_detected_language: string | null
          ai_gated_at: string | null
          ai_input_hash: string | null
          ai_likely_category: string | null
          ai_model: string | null
          ai_quality_score: number | null
          ai_reasons: NonNullable<Json>
          ai_spam_score: number | null
          author: string | null
          created_at: string
          dead: boolean
          decision: string | null
          description: string | null
          episode_count: number | null
          id: string
          image_url: string | null
          import_id: string | null
          language: string | null
          last_http_status: number | null
          newest_item_at: string | null
          next_process_attempt_at: string | null
          pi_id: number | null
          process_attempts: number
          processed: boolean
          processed_at: string | null
          reject_reason: string | null
          rss_url: string
          rss_url_norm: string | null
          score: number | null
          title: string | null
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          ai_active_signal?: string | null
          ai_confidence?: number | null
          ai_decision?: string | null
          ai_detected_language?: string | null
          ai_gated_at?: string | null
          ai_input_hash?: string | null
          ai_likely_category?: string | null
          ai_model?: string | null
          ai_quality_score?: number | null
          ai_reasons?: NonNullable<Json>
          ai_spam_score?: number | null
          author?: string | null
          created_at?: string
          dead?: boolean
          decision?: string | null
          description?: string | null
          episode_count?: number | null
          id?: string
          image_url?: string | null
          import_id?: string | null
          language?: string | null
          last_http_status?: number | null
          newest_item_at?: string | null
          next_process_attempt_at?: string | null
          pi_id?: number | null
          process_attempts?: number
          processed?: boolean
          processed_at?: string | null
          reject_reason?: string | null
          rss_url: string
          rss_url_norm?: string | null
          score?: number | null
          title?: string | null
          website_url?: string | null
        }
        Update: {
          ai_active_signal?: string | null
          ai_confidence?: number | null
          ai_decision?: string | null
          ai_detected_language?: string | null
          ai_gated_at?: string | null
          ai_input_hash?: string | null
          ai_likely_category?: string | null
          ai_model?: string | null
          ai_quality_score?: number | null
          ai_reasons?: NonNullable<Json>
          ai_spam_score?: number | null
          author?: string | null
          created_at?: string
          dead?: boolean
          decision?: string | null
          description?: string | null
          episode_count?: number | null
          id?: string
          image_url?: string | null
          import_id?: string | null
          language?: string | null
          last_http_status?: number | null
          newest_item_at?: string | null
          next_process_attempt_at?: string | null
          pi_id?: number | null
          process_attempts?: number
          processed?: boolean
          processed_at?: string | null
          reject_reason?: string | null
          rss_url?: string
          rss_url_norm?: string | null
          score?: number | null
          title?: string | null
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pi_feed_staging_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "pi_dump_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_item_blocks: {
        Row: {
          cleared_at: string | null
          created_at: string
          id: string
          item_id: string
          item_kind: string
          reason: string
          run_id: string | null
          runner: string
          stage: string | null
        }
        ComputedFields: never
        Insert: {
          cleared_at?: string | null
          created_at?: string
          id?: string
          item_id: string
          item_kind: string
          reason: string
          run_id?: string | null
          runner: string
          stage?: string | null
        }
        Update: {
          cleared_at?: string | null
          created_at?: string
          id?: string
          item_id?: string
          item_kind?: string
          reason?: string
          run_id?: string | null
          runner?: string
          stage?: string | null
        }
        Relationships: []
      }
      pipeline_runner_runs: {
        Row: {
          effective_limit: number | null
          error: string | null
          finished_at: string | null
          heartbeat_at: string
          id: string
          meta: NonNullable<Json>
          outcome: string
          runner: string
          stage: string | null
          stage_ms: NonNullable<Json>
          started_at: string
          target_ids: string[] | null
        }
        ComputedFields: never
        Insert: {
          effective_limit?: number | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string
          id?: string
          meta?: NonNullable<Json>
          outcome?: string
          runner: string
          stage?: string | null
          stage_ms?: NonNullable<Json>
          started_at?: string
          target_ids?: string[] | null
        }
        Update: {
          effective_limit?: number | null
          error?: string | null
          finished_at?: string | null
          heartbeat_at?: string
          id?: string
          meta?: NonNullable<Json>
          outcome?: string
          runner?: string
          stage?: string | null
          stage_ms?: NonNullable<Json>
          started_at?: string
          target_ids?: string[] | null
        }
        Relationships: []
      }
      playback_progress: {
        Row: {
          completed: boolean
          duration_seconds: number | null
          episode_id: string
          position_seconds: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          duration_seconds?: number | null
          episode_id: string
          position_seconds?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          completed?: boolean
          duration_seconds?: number | null
          episode_id?: string
          position_seconds?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      player_events: {
        Row: {
          created_at: string
          duration_sec: number | null
          episode_id: string | null
          event_type: string
          id: string
          meta: NonNullable<Json>
          playback_rate: number | null
          podcast_id: string | null
          position_sec: number | null
          session_id: string | null
          user_agent: string | null
          viewport_width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_sec?: number | null
          episode_id?: string | null
          event_type: string
          id?: string
          meta?: NonNullable<Json>
          playback_rate?: number | null
          podcast_id?: string | null
          position_sec?: number | null
          session_id?: string | null
          user_agent?: string | null
          viewport_width?: number | null
        }
        Update: {
          created_at?: string
          duration_sec?: number | null
          episode_id?: string | null
          event_type?: string
          id?: string
          meta?: NonNullable<Json>
          playback_rate?: number | null
          podcast_id?: string | null
          position_sec?: number | null
          session_id?: string | null
          user_agent?: string | null
          viewport_width?: number | null
        }
        Relationships: []
      }
      podcast_aliases: {
        Row: {
          alias: string
          confidence: number
          created_at: string
          id: string
          normalized_alias: string
          podcast_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          alias: string
          confidence?: number
          created_at?: string
          id?: string
          normalized_alias: string
          podcast_id: string
          source?: string
        }
        Update: {
          alias?: string
          confidence?: number
          created_at?: string
          id?: string
          normalized_alias?: string
          podcast_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_aliases_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_aliases_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_aliases_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_aliases_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_aliases_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_aliases_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_boilerplate_blocks: {
        Row: {
          block_hash: string
          block_text: string
          detected_at: string
          hit_count: number
          podcast_id: string
        }
        ComputedFields: never
        Insert: {
          block_hash: string
          block_text: string
          detected_at?: string
          hit_count?: number
          podcast_id: string
        }
        Update: {
          block_hash?: string
          block_text?: string
          detected_at?: string
          hit_count?: number
          podcast_id?: string
        }
        Relationships: []
      }
      podcast_canonical_mappings: {
        Row: {
          alias_podcast_id: string
          alias_slug: string
          applied_at: string
          before_state: NonNullable<Json>
          canonical_podcast_id: string
          canonical_slug: string
          evidence: NonNullable<Json>
          group_key: string
          reverted_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alias_podcast_id: string
          alias_slug: string
          applied_at?: string
          before_state?: NonNullable<Json>
          canonical_podcast_id: string
          canonical_slug: string
          evidence?: NonNullable<Json>
          group_key: string
          reverted_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          alias_podcast_id?: string
          alias_slug?: string
          applied_at?: string
          before_state?: NonNullable<Json>
          canonical_podcast_id?: string
          canonical_slug?: string
          evidence?: NonNullable<Json>
          group_key?: string
          reverted_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: true
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: true
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: true
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_alias_podcast_id_fkey"
            columns: ["alias_podcast_id"]
            isOneToOne: true
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_canonical_mappings_canonical_podcast_id_fkey"
            columns: ["canonical_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_channel_meta: {
        Row: {
          author: string | null
          channel_link: string | null
          copyright: string | null
          owner_email_domain: string | null
          owner_name: string | null
          podcast_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          channel_link?: string | null
          copyright?: string | null
          owner_email_domain?: string | null
          owner_name?: string | null
          podcast_id: string
          updated_at?: string
        }
        Update: {
          author?: string | null
          channel_link?: string | null
          copyright?: string | null
          owner_email_domain?: string | null
          owner_name?: string | null
          podcast_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_channel_meta_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_channel_meta_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_channel_meta_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_channel_meta_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_channel_meta_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_channel_meta_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_charts: {
        Row: {
          country: string
          created_at: string
          id: string
          image_url: string | null
          matched_via: string | null
          podcast_id: string | null
          rank: number
          raw_artist: string | null
          raw_external_id: string | null
          raw_name: string
          raw_url: string | null
          snapshot_at: string
          source: string
        }
        ComputedFields: never
        Insert: {
          country?: string
          created_at?: string
          id?: string
          image_url?: string | null
          matched_via?: string | null
          podcast_id?: string | null
          rank: number
          raw_artist?: string | null
          raw_external_id?: string | null
          raw_name: string
          raw_url?: string | null
          snapshot_at?: string
          source: string
        }
        Update: {
          country?: string
          created_at?: string
          id?: string
          image_url?: string | null
          matched_via?: string | null
          podcast_id?: string | null
          rank?: number
          raw_artist?: string | null
          raw_external_id?: string | null
          raw_name?: string
          raw_url?: string | null
          snapshot_at?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_charts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_charts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_charts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_charts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_charts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_charts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_discovery_leads: {
        Row: {
          apple_id: number | null
          attempts: number
          created_at: string
          decided_at: string
          decision: string
          decision_reason: string | null
          episode_count: number | null
          first_episode_at: string | null
          first_seen_at: string
          id: string
          is_new_launch: boolean
          known_podcast_id: string | null
          lane: string
          language_evidence: NonNullable<Json>
          last_error: string | null
          last_seen_at: string
          latest_episode_at: string | null
          launch_at: string | null
          lead_key: string
          next_attempt_at: string | null
          pi_id: number | null
          publisher: string | null
          rss_url: string | null
          rss_url_norm: string | null
          source_urls: NonNullable<Json>
          spotify_id: string | null
          staging_id: string | null
          title: string
          title_norm: string
          updated_at: string
          website_url: string | null
          youtube_channel_id: string | null
          youtube_playlist_id: string | null
          youtube_video_ids: string[]
        }
        ComputedFields: never
        Insert: {
          apple_id?: number | null
          attempts?: number
          created_at?: string
          decided_at?: string
          decision: string
          decision_reason?: string | null
          episode_count?: number | null
          first_episode_at?: string | null
          first_seen_at?: string
          id?: string
          is_new_launch?: boolean
          known_podcast_id?: string | null
          lane: string
          language_evidence?: NonNullable<Json>
          last_error?: string | null
          last_seen_at?: string
          latest_episode_at?: string | null
          launch_at?: string | null
          lead_key: string
          next_attempt_at?: string | null
          pi_id?: number | null
          publisher?: string | null
          rss_url?: string | null
          rss_url_norm?: string | null
          source_urls?: NonNullable<Json>
          spotify_id?: string | null
          staging_id?: string | null
          title: string
          title_norm?: string
          updated_at?: string
          website_url?: string | null
          youtube_channel_id?: string | null
          youtube_playlist_id?: string | null
          youtube_video_ids?: string[]
        }
        Update: {
          apple_id?: number | null
          attempts?: number
          created_at?: string
          decided_at?: string
          decision?: string
          decision_reason?: string | null
          episode_count?: number | null
          first_episode_at?: string | null
          first_seen_at?: string
          id?: string
          is_new_launch?: boolean
          known_podcast_id?: string | null
          lane?: string
          language_evidence?: NonNullable<Json>
          last_error?: string | null
          last_seen_at?: string
          latest_episode_at?: string | null
          launch_at?: string | null
          lead_key?: string
          next_attempt_at?: string | null
          pi_id?: number | null
          publisher?: string | null
          rss_url?: string | null
          rss_url_norm?: string | null
          source_urls?: NonNullable<Json>
          spotify_id?: string | null
          staging_id?: string | null
          title?: string
          title_norm?: string
          updated_at?: string
          website_url?: string | null
          youtube_channel_id?: string | null
          youtube_playlist_id?: string | null
          youtube_video_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "podcast_discovery_leads_known_podcast_id_fkey"
            columns: ["known_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_discovery_leads_known_podcast_id_fkey"
            columns: ["known_podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_discovery_leads_known_podcast_id_fkey"
            columns: ["known_podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_discovery_leads_known_podcast_id_fkey"
            columns: ["known_podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_discovery_leads_known_podcast_id_fkey"
            columns: ["known_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_discovery_leads_known_podcast_id_fkey"
            columns: ["known_podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_discovery_lease: {
        Row: {
          acquired_at: string
          id: boolean
          locked_until: string
          owner: string
        }
        ComputedFields: never
        Insert: {
          acquired_at?: string
          id?: boolean
          locked_until: string
          owner: string
        }
        Update: {
          acquired_at?: string
          id?: boolean
          locked_until?: string
          owner?: string
        }
        Relationships: []
      }
      podcast_discovery_runs: {
        Row: {
          detail: NonNullable<Json>
          duplicates: number
          eligible_imports: number
          error: string | null
          errors: number
          finished_at: string | null
          id: string
          lane: string
          language_rejects: number
          leads_saved: number
          outcome: string
          pages_fetched: number
          scanned: number
          started_at: string
          truly_new: number
          youtube_other_units: number
          youtube_searches: number
        }
        ComputedFields: never
        Insert: {
          detail?: NonNullable<Json>
          duplicates?: number
          eligible_imports?: number
          error?: string | null
          errors?: number
          finished_at?: string | null
          id?: string
          lane: string
          language_rejects?: number
          leads_saved?: number
          outcome?: string
          pages_fetched?: number
          scanned?: number
          started_at?: string
          truly_new?: number
          youtube_other_units?: number
          youtube_searches?: number
        }
        Update: {
          detail?: NonNullable<Json>
          duplicates?: number
          eligible_imports?: number
          error?: string | null
          errors?: number
          finished_at?: string | null
          id?: string
          lane?: string
          language_rejects?: number
          leads_saved?: number
          outcome?: string
          pages_fetched?: number
          scanned?: number
          started_at?: string
          truly_new?: number
          youtube_other_units?: number
          youtube_searches?: number
        }
        Relationships: []
      }
      podcast_discovery_youtube_reservations: {
        Row: {
          id: number
          other_units: number
          owner: string
          quota_day: string
          reserved_at: string
          searches: number
        }
        ComputedFields: never
        Insert: {
          id?: never
          other_units?: number
          owner: string
          quota_day: string
          reserved_at?: string
          searches?: number
        }
        Update: {
          id?: never
          other_units?: number
          owner?: string
          quota_day?: string
          reserved_at?: string
          searches?: number
        }
        Relationships: []
      }
      podcast_email_subscriptions: {
        Row: {
          created_at: string
          email: string
          id: string
          last_sent_at: string | null
          podcast_id: string
          source: string | null
          unsubscribe_token: string
          unsubscribed_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          last_sent_at?: string | null
          podcast_id: string
          source?: string | null
          unsubscribe_token?: string
          unsubscribed_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          last_sent_at?: string | null
          podcast_id?: string
          source?: string | null
          unsubscribe_token?: string
          unsubscribed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "podcast_email_subscriptions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_email_subscriptions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_email_subscriptions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_email_subscriptions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_email_subscriptions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_email_subscriptions_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_embedding_failures: {
        Row: {
          attempts: number
          last_error: string | null
          next_attempt_at: string
          podcast_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          last_error?: string | null
          next_attempt_at?: string
          podcast_id: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          last_error?: string | null
          next_attempt_at?: string
          podcast_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      podcast_embeddings: {
        Row: {
          checked_at: string | null
          content_hash: string
          content_version: number
          embedding: string
          model: string
          podcast_id: string
          rec_group: string | null
          top_topics: string[] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          content_hash: string
          content_version?: number
          embedding: string
          model: string
          podcast_id: string
          rec_group?: string | null
          top_topics?: string[] | null
          updated_at?: string
        }
        Update: {
          checked_at?: string | null
          content_hash?: string
          content_version?: number
          embedding?: string
          model?: string
          podcast_id?: string
          rec_group?: string | null
          top_topics?: string[] | null
          updated_at?: string
        }
        Relationships: []
      }
      podcast_feed_blocklist: {
        Row: {
          apple_show_key: string | null
          blocked_at: string
          blocked_by: string | null
          reason: string
          rss_url: string
          rss_url_key: string
          spotify_show_key: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          apple_show_key?: string | null
          blocked_at?: string
          blocked_by?: string | null
          reason: string
          rss_url: string
          rss_url_key: string
          spotify_show_key?: string | null
          title?: string | null
        }
        Update: {
          apple_show_key?: string | null
          blocked_at?: string
          blocked_by?: string | null
          reason?: string
          rss_url?: string
          rss_url_key?: string
          spotify_show_key?: string | null
          title?: string | null
        }
        Relationships: []
      }
      podcast_language_cleanup_log: {
        Row: {
          deleted_ai_job_count: number
          deleted_at: string
          deleted_embedding_count: number
          deleted_related_episode_count: number
          deletion_reason: string
          detected_language: string | null
          evidence: NonNullable<Json>
          foreign_score: number | null
          hungarian_score: number | null
          id: string
          podcast_id: string | null
          rss_url: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          deleted_ai_job_count?: number
          deleted_at?: string
          deleted_embedding_count?: number
          deleted_related_episode_count?: number
          deletion_reason: string
          detected_language?: string | null
          evidence?: NonNullable<Json>
          foreign_score?: number | null
          hungarian_score?: number | null
          id?: string
          podcast_id?: string | null
          rss_url?: string | null
          title?: string | null
        }
        Update: {
          deleted_ai_job_count?: number
          deleted_at?: string
          deleted_embedding_count?: number
          deleted_related_episode_count?: number
          deletion_reason?: string
          detected_language?: string | null
          evidence?: NonNullable<Json>
          foreign_score?: number | null
          hungarian_score?: number | null
          id?: string
          podcast_id?: string | null
          rss_url?: string | null
          title?: string | null
        }
        Relationships: []
      }
      podcast_language_review_queue: {
        Row: {
          created_at: string
          detected_language: string | null
          evidence: NonNullable<Json>
          foreign_score: number | null
          hungarian_score: number | null
          id: string
          podcast_id: string
          reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          rss_url: string | null
          status: string
          title: string | null
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detected_language?: string | null
          evidence?: NonNullable<Json>
          foreign_score?: number | null
          hungarian_score?: number | null
          id?: string
          podcast_id: string
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          rss_url?: string | null
          status?: string
          title?: string | null
          website_url?: string | null
        }
        Update: {
          created_at?: string
          detected_language?: string | null
          evidence?: NonNullable<Json>
          foreign_score?: number | null
          hungarian_score?: number | null
          id?: string
          podcast_id?: string
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          rss_url?: string | null
          status?: string
          title?: string | null
          website_url?: string | null
        }
        Relationships: []
      }
      podcast_outreach_contacts: {
        Row: {
          created_at: string
          extract_error: string | null
          extract_status: string
          extracted_at: string | null
          extracted_from: string | null
          id: string
          last_contacted_at: string | null
          notes: string | null
          outreach_status: string
          owner_email: string | null
          owner_name: string | null
          podcast_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extract_error?: string | null
          extract_status?: string
          extracted_at?: string | null
          extracted_from?: string | null
          id?: string
          last_contacted_at?: string | null
          notes?: string | null
          outreach_status?: string
          owner_email?: string | null
          owner_name?: string | null
          podcast_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          extract_error?: string | null
          extract_status?: string
          extracted_at?: string | null
          extracted_from?: string | null
          id?: string
          last_contacted_at?: string | null
          notes?: string | null
          outreach_status?: string
          owner_email?: string | null
          owner_name?: string | null
          podcast_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_outreach_contacts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_outreach_contacts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_outreach_contacts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_outreach_contacts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_outreach_contacts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_outreach_contacts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_publishers: {
        Row: {
          created_at: string
          evidence: NonNullable<Json>
          organization_id: string
          podcast_id: string
          sources: string[]
          status: string
          strength: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evidence?: NonNullable<Json>
          organization_id: string
          podcast_id: string
          sources?: string[]
          status: string
          strength?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          evidence?: NonNullable<Json>
          organization_id?: string
          podcast_id?: string
          sources?: string[]
          status?: string
          strength?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_publishers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_publishers_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_publishers_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_publishers_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_publishers_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_publishers_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_publishers_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_shadow_ranks: {
        Row: {
          hu_v1: Json | null
          hu_v2: Json | null
          podcast_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          hu_v1?: Json | null
          hu_v2?: Json | null
          podcast_id: string
          updated_at?: string
        }
        Update: {
          hu_v1?: Json | null
          hu_v2?: Json | null
          podcast_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_shadow_ranks_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_shadow_ranks_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_shadow_ranks_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_shadow_ranks_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_shadow_ranks_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_shadow_ranks_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_spotify_snapshots: {
        Row: {
          captured_at: string
          followers: number | null
          id: number
          podcast_id: string
          popularity: number | null
          snapshot_date: string
          spotify_id: string
          total_episodes: number | null
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          followers?: number | null
          id?: number
          podcast_id: string
          popularity?: number | null
          snapshot_date?: string
          spotify_id: string
          total_episodes?: number | null
        }
        Update: {
          captured_at?: string
          followers?: number | null
          id?: number
          podcast_id?: string
          popularity?: number | null
          snapshot_date?: string
          spotify_id?: string
          total_episodes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "podcast_spotify_snapshots_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_spotify_snapshots_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_spotify_snapshots_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_spotify_snapshots_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_spotify_snapshots_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_spotify_snapshots_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_topic_map: {
        Row: {
          confidence: number
          created_at: string
          podcast_id: string
          source: string | null
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          podcast_id: string
          source?: string | null
          topic_id: string
        }
        Update: {
          confidence?: number
          created_at?: string
          podcast_id?: string
          source?: string | null
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_topic_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_topic_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_topic_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_topic_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_topic_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_topic_map_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_topic_map_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_topic_map_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "v_canonical_topic_aliases"
            referencedColumns: ["topic_id"]
          },
        ]
      }
      podcast_youtube_candidate_recheck_state: {
        Row: {
          attempts: number
          claimed_until: string | null
          detail: Json | null
          last_checked_at: string | null
          next_check_at: string | null
          outcome: string | null
          podcast_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_until?: string | null
          detail?: Json | null
          last_checked_at?: string | null
          next_check_at?: string | null
          outcome?: string | null
          podcast_id: string
        }
        Update: {
          attempts?: number
          claimed_until?: string | null
          detail?: Json | null
          last_checked_at?: string | null
          next_check_at?: string | null
          outcome?: string | null
          podcast_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_youtube_candidate_recheck_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_candidate_recheck_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_candidate_recheck_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_youtube_candidate_recheck_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_candidate_recheck_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_candidate_recheck_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_youtube_candidates: {
        Row: {
          channel_description: string | null
          channel_thumbnail_url: string | null
          channel_title: string | null
          confidence: string
          created_at: string
          found_by: string | null
          id: string
          match_score: number | null
          podcast_id: string
          status: string
          subscriber_count: number | null
          updated_at: string
          validated_by: string | null
          validation_reason: NonNullable<Json>
          video_count: number | null
          youtube_channel_id: string
        }
        ComputedFields: never
        Insert: {
          channel_description?: string | null
          channel_thumbnail_url?: string | null
          channel_title?: string | null
          confidence?: string
          created_at?: string
          found_by?: string | null
          id?: string
          match_score?: number | null
          podcast_id: string
          status?: string
          subscriber_count?: number | null
          updated_at?: string
          validated_by?: string | null
          validation_reason?: NonNullable<Json>
          video_count?: number | null
          youtube_channel_id: string
        }
        Update: {
          channel_description?: string | null
          channel_thumbnail_url?: string | null
          channel_title?: string | null
          confidence?: string
          created_at?: string
          found_by?: string | null
          id?: string
          match_score?: number | null
          podcast_id?: string
          status?: string
          subscriber_count?: number | null
          updated_at?: string
          validated_by?: string | null
          validation_reason?: NonNullable<Json>
          video_count?: number | null
          youtube_channel_id?: string
        }
        Relationships: []
      }
      podcast_youtube_channel_confirm_log: {
        Row: {
          before_state: NonNullable<Json>
          created_at: string
          evidence: NonNullable<Json>
          id: number
          lane: string
          podcast_id: string
          undone_at: string | null
          youtube_channel_id: string
        }
        ComputedFields: never
        Insert: {
          before_state: NonNullable<Json>
          created_at?: string
          evidence: NonNullable<Json>
          id?: never
          lane: string
          podcast_id: string
          undone_at?: string | null
          youtube_channel_id: string
        }
        Update: {
          before_state?: NonNullable<Json>
          created_at?: string
          evidence?: NonNullable<Json>
          id?: never
          lane?: string
          podcast_id?: string
          undone_at?: string | null
          youtube_channel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_youtube_channel_confirm_log_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_channel_confirm_log_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_channel_confirm_log_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_youtube_channel_confirm_log_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_channel_confirm_log_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_channel_confirm_log_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcast_youtube_first_party_state: {
        Row: {
          attempts: number
          claimed_until: string | null
          detail: Json | null
          last_checked_at: string | null
          next_check_at: string | null
          outcome: string | null
          podcast_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_until?: string | null
          detail?: Json | null
          last_checked_at?: string | null
          next_check_at?: string | null
          outcome?: string | null
          podcast_id: string
        }
        Update: {
          attempts?: number
          claimed_until?: string | null
          detail?: Json | null
          last_checked_at?: string | null
          next_check_at?: string | null
          outcome?: string | null
          podcast_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "podcast_youtube_first_party_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_first_party_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_first_party_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "podcast_youtube_first_party_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_first_party_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "podcast_youtube_first_party_state_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      podcasts: {
        Row: {
          ai_category_alt: string | null
          ai_category_at: string | null
          ai_category_confidence: number | null
          ai_category_model: string | null
          ai_category_needs_review: boolean | null
          ai_enrich_input_hash: string | null
          ai_enrich_prompt_version: string | null
          ai_enriched_at: string | null
          ai_entities_version: number
          ai_quality_input_hash: string | null
          ai_quality_model: string | null
          ai_quality_reason: NonNullable<Json>
          ai_quality_score: number | null
          ai_quality_updated_at: string | null
          ai_spam_score: number | null
          apple_url: string | null
          category: string | null
          consecutive_failure_count: number
          country: string | null
          crawl_priority: string | null
          crawl_state: string
          created_at: string
          deep_hydration_error: string | null
          deep_hydration_status: string
          deep_hydration_target: number | null
          description: string | null
          detected_language: string | null
          display_title: string | null
          featured: boolean
          featured_rank: number | null
          feed_reconciliation: Json | null
          foreign_score: number | null
          full_backfill_completed_at: string | null
          hosts: string[]
          hosts_source: string | null
          hosts_updated_at: string | null
          hungarian_score: number | null
          hydrated_episode_count: number
          id: string
          image_url: string | null
          is_hungarian: boolean
          is_sample: boolean
          language: string | null
          language_checked_at: string | null
          language_decision: string | null
          language_evidence: NonNullable<Json>
          language_rejection_reason: string | null
          last_deep_hydrated_at: string | null
          last_etag: string | null
          last_fetch_duplicate_count: number
          last_fetch_error: string | null
          last_fetch_new_count: number
          last_fetched_at: string | null
          last_modified: string | null
          last_rss_hunt_at: string | null
          manual_rank_boost: number
          next_fetch_at: string | null
          next_rss_hunt_at: string | null
          normalized_title: string | null
          notify_new_episodes: boolean
          pi_backfill_approved: boolean | null
          pi_backfill_completed_at: string | null
          pi_backfill_dry_run: Json | null
          pi_backfill_episode_count: number | null
          pi_backfill_error: string | null
          pi_backfill_peeked_at: string | null
          podiverzum_rank: number
          publisher_feed_url: string | null
          quarantined_until: string | null
          rank_label: string | null
          rank_reason: NonNullable<Json>
          rank_updated_at: string | null
          refresh_interval_minutes: number
          rss_hunt_attempts: number
          rss_status: string
          rss_url: string | null
          rss_url_norm: string | null
          search_text: string | null
          search_tsv: unknown
          seo_description: string | null
          seo_title: string | null
          shadow_computed_at: string | null
          shadow_rank: number | null
          shadow_rank_components: NonNullable<Json>
          shadow_rank_tier: string | null
          slug: string
          source: string | null
          spotify_available_markets: string[] | null
          spotify_copyrights: Json | null
          spotify_description: string | null
          spotify_episodes_last_synced_at: string | null
          spotify_explicit: boolean | null
          spotify_followers: number | null
          spotify_html_description: string | null
          spotify_id: string | null
          spotify_image_url: string | null
          spotify_image_url_300: string | null
          spotify_image_url_64: string | null
          spotify_image_url_640: string | null
          spotify_is_externally_hosted: boolean | null
          spotify_languages: string[] | null
          spotify_last_synced_at: string | null
          spotify_match_confidence: number | null
          spotify_match_method: string | null
          spotify_match_status: string | null
          spotify_media_type: string | null
          spotify_popularity: number | null
          spotify_publisher: string | null
          spotify_show_enriched_at: string | null
          spotify_total_episodes: number | null
          spotify_url: string | null
          summary: string | null
          title: string
          updated_at: string
          website_url: string | null
          youtube_channel_id: string | null
          youtube_channel_title: string | null
          youtube_episode_count: number | null
          youtube_last_episode_pair_at: string | null
          youtube_last_scouted_at: string | null
          youtube_paired_at: string | null
          youtube_pairing_status: string
          youtube_url: string | null
        }
        ComputedFields: never
        Insert: {
          ai_category_alt?: string | null
          ai_category_at?: string | null
          ai_category_confidence?: number | null
          ai_category_model?: string | null
          ai_category_needs_review?: boolean | null
          ai_enrich_input_hash?: string | null
          ai_enrich_prompt_version?: string | null
          ai_enriched_at?: string | null
          ai_entities_version?: number
          ai_quality_input_hash?: string | null
          ai_quality_model?: string | null
          ai_quality_reason?: NonNullable<Json>
          ai_quality_score?: number | null
          ai_quality_updated_at?: string | null
          ai_spam_score?: number | null
          apple_url?: string | null
          category?: string | null
          consecutive_failure_count?: number
          country?: string | null
          crawl_priority?: string | null
          crawl_state?: string
          created_at?: string
          deep_hydration_error?: string | null
          deep_hydration_status?: string
          deep_hydration_target?: number | null
          description?: string | null
          detected_language?: string | null
          display_title?: string | null
          featured?: boolean
          featured_rank?: number | null
          feed_reconciliation?: Json | null
          foreign_score?: number | null
          full_backfill_completed_at?: string | null
          hosts?: string[]
          hosts_source?: string | null
          hosts_updated_at?: string | null
          hungarian_score?: number | null
          hydrated_episode_count?: number
          id?: string
          image_url?: string | null
          is_hungarian?: boolean
          is_sample?: boolean
          language?: string | null
          language_checked_at?: string | null
          language_decision?: string | null
          language_evidence?: NonNullable<Json>
          language_rejection_reason?: string | null
          last_deep_hydrated_at?: string | null
          last_etag?: string | null
          last_fetch_duplicate_count?: number
          last_fetch_error?: string | null
          last_fetch_new_count?: number
          last_fetched_at?: string | null
          last_modified?: string | null
          last_rss_hunt_at?: string | null
          manual_rank_boost?: number
          next_fetch_at?: string | null
          next_rss_hunt_at?: string | null
          normalized_title?: never
          notify_new_episodes?: boolean
          pi_backfill_approved?: boolean | null
          pi_backfill_completed_at?: string | null
          pi_backfill_dry_run?: Json | null
          pi_backfill_episode_count?: number | null
          pi_backfill_error?: string | null
          pi_backfill_peeked_at?: string | null
          podiverzum_rank?: number
          publisher_feed_url?: string | null
          quarantined_until?: string | null
          rank_label?: string | null
          rank_reason?: NonNullable<Json>
          rank_updated_at?: string | null
          refresh_interval_minutes?: number
          rss_hunt_attempts?: number
          rss_status?: string
          rss_url?: string | null
          rss_url_norm?: string | null
          search_text?: string | null
          search_tsv?: unknown
          seo_description?: string | null
          seo_title?: string | null
          shadow_computed_at?: string | null
          shadow_rank?: number | null
          shadow_rank_components?: NonNullable<Json>
          shadow_rank_tier?: string | null
          slug: string
          source?: string | null
          spotify_available_markets?: string[] | null
          spotify_copyrights?: Json | null
          spotify_description?: string | null
          spotify_episodes_last_synced_at?: string | null
          spotify_explicit?: boolean | null
          spotify_followers?: number | null
          spotify_html_description?: string | null
          spotify_id?: string | null
          spotify_image_url?: string | null
          spotify_image_url_300?: string | null
          spotify_image_url_64?: string | null
          spotify_image_url_640?: string | null
          spotify_is_externally_hosted?: boolean | null
          spotify_languages?: string[] | null
          spotify_last_synced_at?: string | null
          spotify_match_confidence?: number | null
          spotify_match_method?: string | null
          spotify_match_status?: string | null
          spotify_media_type?: string | null
          spotify_popularity?: number | null
          spotify_publisher?: string | null
          spotify_show_enriched_at?: string | null
          spotify_total_episodes?: number | null
          spotify_url?: string | null
          summary?: string | null
          title: string
          updated_at?: string
          website_url?: string | null
          youtube_channel_id?: string | null
          youtube_channel_title?: string | null
          youtube_episode_count?: number | null
          youtube_last_episode_pair_at?: string | null
          youtube_last_scouted_at?: string | null
          youtube_paired_at?: string | null
          youtube_pairing_status?: string
          youtube_url?: string | null
        }
        Update: {
          ai_category_alt?: string | null
          ai_category_at?: string | null
          ai_category_confidence?: number | null
          ai_category_model?: string | null
          ai_category_needs_review?: boolean | null
          ai_enrich_input_hash?: string | null
          ai_enrich_prompt_version?: string | null
          ai_enriched_at?: string | null
          ai_entities_version?: number
          ai_quality_input_hash?: string | null
          ai_quality_model?: string | null
          ai_quality_reason?: NonNullable<Json>
          ai_quality_score?: number | null
          ai_quality_updated_at?: string | null
          ai_spam_score?: number | null
          apple_url?: string | null
          category?: string | null
          consecutive_failure_count?: number
          country?: string | null
          crawl_priority?: string | null
          crawl_state?: string
          created_at?: string
          deep_hydration_error?: string | null
          deep_hydration_status?: string
          deep_hydration_target?: number | null
          description?: string | null
          detected_language?: string | null
          display_title?: string | null
          featured?: boolean
          featured_rank?: number | null
          feed_reconciliation?: Json | null
          foreign_score?: number | null
          full_backfill_completed_at?: string | null
          hosts?: string[]
          hosts_source?: string | null
          hosts_updated_at?: string | null
          hungarian_score?: number | null
          hydrated_episode_count?: number
          id?: string
          image_url?: string | null
          is_hungarian?: boolean
          is_sample?: boolean
          language?: string | null
          language_checked_at?: string | null
          language_decision?: string | null
          language_evidence?: NonNullable<Json>
          language_rejection_reason?: string | null
          last_deep_hydrated_at?: string | null
          last_etag?: string | null
          last_fetch_duplicate_count?: number
          last_fetch_error?: string | null
          last_fetch_new_count?: number
          last_fetched_at?: string | null
          last_modified?: string | null
          last_rss_hunt_at?: string | null
          manual_rank_boost?: number
          next_fetch_at?: string | null
          next_rss_hunt_at?: string | null
          normalized_title?: never
          notify_new_episodes?: boolean
          pi_backfill_approved?: boolean | null
          pi_backfill_completed_at?: string | null
          pi_backfill_dry_run?: Json | null
          pi_backfill_episode_count?: number | null
          pi_backfill_error?: string | null
          pi_backfill_peeked_at?: string | null
          podiverzum_rank?: number
          publisher_feed_url?: string | null
          quarantined_until?: string | null
          rank_label?: string | null
          rank_reason?: NonNullable<Json>
          rank_updated_at?: string | null
          refresh_interval_minutes?: number
          rss_hunt_attempts?: number
          rss_status?: string
          rss_url?: string | null
          rss_url_norm?: string | null
          search_text?: string | null
          search_tsv?: unknown
          seo_description?: string | null
          seo_title?: string | null
          shadow_computed_at?: string | null
          shadow_rank?: number | null
          shadow_rank_components?: NonNullable<Json>
          shadow_rank_tier?: string | null
          slug?: string
          source?: string | null
          spotify_available_markets?: string[] | null
          spotify_copyrights?: Json | null
          spotify_description?: string | null
          spotify_episodes_last_synced_at?: string | null
          spotify_explicit?: boolean | null
          spotify_followers?: number | null
          spotify_html_description?: string | null
          spotify_id?: string | null
          spotify_image_url?: string | null
          spotify_image_url_300?: string | null
          spotify_image_url_64?: string | null
          spotify_image_url_640?: string | null
          spotify_is_externally_hosted?: boolean | null
          spotify_languages?: string[] | null
          spotify_last_synced_at?: string | null
          spotify_match_confidence?: number | null
          spotify_match_method?: string | null
          spotify_match_status?: string | null
          spotify_media_type?: string | null
          spotify_popularity?: number | null
          spotify_publisher?: string | null
          spotify_show_enriched_at?: string | null
          spotify_total_episodes?: number | null
          spotify_url?: string | null
          summary?: string | null
          title?: string
          updated_at?: string
          website_url?: string | null
          youtube_channel_id?: string | null
          youtube_channel_title?: string | null
          youtube_episode_count?: number | null
          youtube_last_episode_pair_at?: string | null
          youtube_last_scouted_at?: string | null
          youtube_paired_at?: string | null
          youtube_pairing_status?: string
          youtube_url?: string | null
        }
        Relationships: []
      }
      prefetch_targets: {
        Row: {
          cadence_pattern: string | null
          cadence_per_week: number
          created_at: string
          episodes_last_60d: number
          gap_queries: NonNullable<Json>
          gsc_avg_position: number | null
          gsc_clicks_28d: number
          gsc_impressions_28d: number
          gsc_top_queries: NonNullable<Json>
          id: string
          last_computed_at: string
          podcast_id: string
          podcast_slug: string
          podcast_title: string
          priority_score: number
          rank_label: string | null
          suggested_actions: NonNullable<Json>
          trend_related_queries: NonNullable<Json>
          trend_rising_queries: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cadence_pattern?: string | null
          cadence_per_week?: number
          created_at?: string
          episodes_last_60d?: number
          gap_queries?: NonNullable<Json>
          gsc_avg_position?: number | null
          gsc_clicks_28d?: number
          gsc_impressions_28d?: number
          gsc_top_queries?: NonNullable<Json>
          id?: string
          last_computed_at?: string
          podcast_id: string
          podcast_slug: string
          podcast_title: string
          priority_score?: number
          rank_label?: string | null
          suggested_actions?: NonNullable<Json>
          trend_related_queries?: NonNullable<Json>
          trend_rising_queries?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          cadence_pattern?: string | null
          cadence_per_week?: number
          created_at?: string
          episodes_last_60d?: number
          gap_queries?: NonNullable<Json>
          gsc_avg_position?: number | null
          gsc_clicks_28d?: number
          gsc_impressions_28d?: number
          gsc_top_queries?: NonNullable<Json>
          id?: string
          last_computed_at?: string
          podcast_id?: string
          podcast_slug?: string
          podcast_title?: string
          priority_score?: number
          rank_label?: string | null
          suggested_actions?: NonNullable<Json>
          trend_related_queries?: NonNullable<Json>
          trend_rising_queries?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prefetch_targets_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "prefetch_targets_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "prefetch_targets_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prefetch_targets_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "prefetch_targets_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "prefetch_targets_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: true
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      profiles: {
        Row: {
          archetype_result: Json | null
          archetype_slug: string | null
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email_notifications_enabled: boolean
          is_public_profile: boolean
          mood_preferences: string[]
          taste_signal_count: number
          taste_vec: string | null
          taste_vec_updated_at: string | null
          updated_at: string
          user_id: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          archetype_result?: Json | null
          archetype_slug?: string | null
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email_notifications_enabled?: boolean
          is_public_profile?: boolean
          mood_preferences?: string[]
          taste_signal_count?: number
          taste_vec?: string | null
          taste_vec_updated_at?: string | null
          updated_at?: string
          user_id: string
          username?: string | null
        }
        Update: {
          archetype_result?: Json | null
          archetype_slug?: string | null
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email_notifications_enabled?: boolean
          is_public_profile?: boolean
          mood_preferences?: string[]
          taste_signal_count?: number
          taste_vec?: string | null
          taste_vec_updated_at?: string | null
          updated_at?: string
          user_id?: string
          username?: string | null
        }
        Relationships: []
      }
      promo_editorial_review_apply_log: {
        Row: {
          after_fields: NonNullable<Json>
          after_fingerprint: string
          after_seo_state: NonNullable<Json>
          applied_at: string
          before_fields: NonNullable<Json>
          before_seo_state: NonNullable<Json>
          clean_hash: string
          episode_id: string
          job_id: string
          original_ai_enriched_at: string | null
          prior_restore_digest: string | null
          rolled_back_at: string | null
          source_kind: string
          state_existed: boolean
        }
        ComputedFields: never
        Insert: {
          after_fields: NonNullable<Json>
          after_fingerprint: string
          after_seo_state: NonNullable<Json>
          applied_at?: string
          before_fields: NonNullable<Json>
          before_seo_state: NonNullable<Json>
          clean_hash: string
          episode_id: string
          job_id: string
          original_ai_enriched_at?: string | null
          prior_restore_digest?: string | null
          rolled_back_at?: string | null
          source_kind: string
          state_existed: boolean
        }
        Update: {
          after_fields?: NonNullable<Json>
          after_fingerprint?: string
          after_seo_state?: NonNullable<Json>
          applied_at?: string
          before_fields?: NonNullable<Json>
          before_seo_state?: NonNullable<Json>
          clean_hash?: string
          episode_id?: string
          job_id?: string
          original_ai_enriched_at?: string | null
          prior_restore_digest?: string | null
          rolled_back_at?: string | null
          source_kind?: string
          state_existed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "promo_editorial_review_apply_log_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "promo_editorial_review_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      promo_editorial_review_items: {
        Row: {
          admission_ref: string
          admitted_fingerprint: string
          episode_id: string
          error: string | null
          expected_clean_hash: string | null
          expected_summary_source: string
          final_fields: Json | null
          fingerprint: string | null
          job_id: string | null
          ordinal: number
          primary_usd: number | null
          priority: number
          proposals: Json | null
          second_usd: number | null
          signals: string[]
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admission_ref: string
          admitted_fingerprint: string
          episode_id: string
          error?: string | null
          expected_clean_hash?: string | null
          expected_summary_source: string
          final_fields?: Json | null
          fingerprint?: string | null
          job_id?: string | null
          ordinal?: never
          primary_usd?: number | null
          priority: number
          proposals?: Json | null
          second_usd?: number | null
          signals?: string[]
          status?: string
          updated_at?: string
        }
        Update: {
          admission_ref?: string
          admitted_fingerprint?: string
          episode_id?: string
          error?: string | null
          expected_clean_hash?: string | null
          expected_summary_source?: string
          final_fields?: Json | null
          fingerprint?: string | null
          job_id?: string | null
          ordinal?: never
          primary_usd?: number | null
          priority?: number
          proposals?: Json | null
          second_usd?: number | null
          signals?: string[]
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "promo_editorial_review_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promo_editorial_review_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "promo_editorial_review_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "promo_editorial_review_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "promo_editorial_review_items_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: true
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "promo_editorial_review_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "promo_editorial_review_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      promo_editorial_review_jobs: {
        Row: {
          actual_cost_usd: number | null
          created_at: string
          files: string[]
          id: string
          last_error: string | null
          lease_token: string | null
          lease_until: string | null
          next_poll_at: string
          primary_accounted_usd: number
          primary_batch_id: string | null
          primary_custom_ids: string[]
          primary_input_file_id: string | null
          reserved_cost_usd: number
          second_batch_id: string | null
          second_custom_ids: string[]
          second_input_file_id: string | null
          second_prepared: boolean
          second_reserved_usd: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_cost_usd?: number | null
          created_at?: string
          files?: string[]
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          next_poll_at?: string
          primary_accounted_usd?: number
          primary_batch_id?: string | null
          primary_custom_ids?: string[]
          primary_input_file_id?: string | null
          reserved_cost_usd?: number
          second_batch_id?: string | null
          second_custom_ids?: string[]
          second_input_file_id?: string | null
          second_prepared?: boolean
          second_reserved_usd?: number
          status?: string
          updated_at?: string
        }
        Update: {
          actual_cost_usd?: number | null
          created_at?: string
          files?: string[]
          id?: string
          last_error?: string | null
          lease_token?: string | null
          lease_until?: string | null
          next_poll_at?: string
          primary_accounted_usd?: number
          primary_batch_id?: string | null
          primary_custom_ids?: string[]
          primary_input_file_id?: string | null
          reserved_cost_usd?: number
          second_batch_id?: string | null
          second_custom_ids?: string[]
          second_input_file_id?: string | null
          second_prepared?: boolean
          second_reserved_usd?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      public_ai_call_budget: {
        Row: {
          calls: number
          day: string
          denied: number
          kind: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          day: string
          denied?: number
          kind: string
          updated_at?: string
        }
        Update: {
          calls?: number
          day?: string
          denied?: number
          kind?: string
          updated_at?: string
        }
        Relationships: []
      }
      queue_health_events: {
        Row: {
          action: string
          created_at: string
          detail: NonNullable<Json>
          id: string
          pending_now: number | null
          pending_prev: number | null
          pending_prev_prev: number | null
          reason: string
          runner: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          pending_now?: number | null
          pending_prev?: number | null
          pending_prev_prev?: number | null
          reason: string
          runner: string
        }
        Update: {
          action?: string
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          pending_now?: number | null
          pending_prev?: number | null
          pending_prev_prev?: number | null
          reason?: string
          runner?: string
        }
        Relationships: []
      }
      reddit_bot_log: {
        Row: {
          action: string
          id: number
          matched_kind: string | null
          matched_name: string | null
          matched_url: string | null
          raw: Json | null
          reason: string | null
          response_id: string | null
          subreddit: string | null
          thing_author: string | null
          thing_id: string | null
          thing_kind: string | null
          thing_url: string | null
          ts: string
        }
        ComputedFields: never
        Insert: {
          action: string
          id?: number
          matched_kind?: string | null
          matched_name?: string | null
          matched_url?: string | null
          raw?: Json | null
          reason?: string | null
          response_id?: string | null
          subreddit?: string | null
          thing_author?: string | null
          thing_id?: string | null
          thing_kind?: string | null
          thing_url?: string | null
          ts?: string
        }
        Update: {
          action?: string
          id?: number
          matched_kind?: string | null
          matched_name?: string | null
          matched_url?: string | null
          raw?: Json | null
          reason?: string | null
          response_id?: string | null
          subreddit?: string | null
          thing_author?: string | null
          thing_id?: string | null
          thing_kind?: string | null
          thing_url?: string | null
          ts?: string
        }
        Relationships: []
      }
      reddit_bot_opt_out: {
        Row: {
          created_at: string
          reason: string | null
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          reason?: string | null
          username: string
        }
        Update: {
          created_at?: string
          reason?: string | null
          username?: string
        }
        Relationships: []
      }
      rss_url_history: {
        Row: {
          changed_at: string
          id: string
          new_url: string
          old_url: string | null
          podcast_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          id?: string
          new_url: string
          old_url?: string | null
          podcast_id: string
          reason: string
        }
        Update: {
          changed_at?: string
          id?: string
          new_url?: string
          old_url?: string | null
          podcast_id?: string
          reason?: string
        }
        Relationships: []
      }
      rss_wave2_items: {
        Row: {
          actual_usd: number | null
          custom_id: string
          fingerprint: string
          job_id: string
          lane: string
          request_line: NonNullable<Json>
          result: Json | null
          snapshot: NonNullable<Json>
          status: string
          target_id: string
        }
        ComputedFields: never
        Insert: {
          actual_usd?: number | null
          custom_id: string
          fingerprint: string
          job_id: string
          lane: string
          request_line: NonNullable<Json>
          result?: Json | null
          snapshot: NonNullable<Json>
          status?: string
          target_id: string
        }
        Update: {
          actual_usd?: number | null
          custom_id?: string
          fingerprint?: string
          job_id?: string
          lane?: string
          request_line?: NonNullable<Json>
          result?: Json | null
          snapshot?: NonNullable<Json>
          status?: string
          target_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rss_wave2_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "rss_wave2_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      rss_wave2_jobs: {
        Row: {
          actual_usd: number | null
          batch_id: string | null
          created_at: string
          id: string
          input_file: string | null
          lane: string
          model: string
          organization_id: string
          reserved_usd: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_usd?: number | null
          batch_id?: string | null
          created_at?: string
          id: string
          input_file?: string | null
          lane: string
          model: string
          organization_id: string
          reserved_usd: number
          status: string
          updated_at?: string
        }
        Update: {
          actual_usd?: number | null
          batch_id?: string | null
          created_at?: string
          id?: string
          input_file?: string | null
          lane?: string
          model?: string
          organization_id?: string
          reserved_usd?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      search_benchmark_competitors: {
        Row: {
          collected_at: string
          collected_by: string | null
          golden_id: string
          id: string
          notes: string | null
          precision_at_5: number | null
          scores: NonNullable<Json>
          source: string
          top_results: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          collected_at?: string
          collected_by?: string | null
          golden_id: string
          id?: string
          notes?: string | null
          precision_at_5?: number | null
          scores?: NonNullable<Json>
          source: string
          top_results?: NonNullable<Json>
        }
        Update: {
          collected_at?: string
          collected_by?: string | null
          golden_id?: string
          id?: string
          notes?: string | null
          precision_at_5?: number | null
          scores?: NonNullable<Json>
          source?: string
          top_results?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "search_benchmark_competitors_golden_id_fkey"
            columns: ["golden_id"]
            isOneToOne: false
            referencedRelation: "search_golden_queries"
            referencedColumns: ["id"]
          },
        ]
      }
      search_benchmark_results: {
        Row: {
          confidence_band: string | null
          created_at: string
          detected_intent: string | null
          golden_id: string
          id: string
          intent_correct: boolean | null
          latency_ms: number | null
          ndcg_at_10: number | null
          notes: string | null
          precision_at_3: number | null
          precision_at_5: number | null
          query: string
          raw_meta: NonNullable<Json>
          reciprocal_rank: number | null
          result_count: number
          run_id: string
          scored_at: string | null
          scores: NonNullable<Json>
          top_results: NonNullable<Json>
          used_cohere: boolean | null
          used_fallback: boolean | null
          used_hyde: boolean | null
          used_must_gate: boolean | null
          used_podcast_pin: boolean | null
          used_vector: boolean | null
        }
        ComputedFields: never
        Insert: {
          confidence_band?: string | null
          created_at?: string
          detected_intent?: string | null
          golden_id: string
          id?: string
          intent_correct?: boolean | null
          latency_ms?: number | null
          ndcg_at_10?: number | null
          notes?: string | null
          precision_at_3?: number | null
          precision_at_5?: number | null
          query: string
          raw_meta?: NonNullable<Json>
          reciprocal_rank?: number | null
          result_count?: number
          run_id: string
          scored_at?: string | null
          scores?: NonNullable<Json>
          top_results?: NonNullable<Json>
          used_cohere?: boolean | null
          used_fallback?: boolean | null
          used_hyde?: boolean | null
          used_must_gate?: boolean | null
          used_podcast_pin?: boolean | null
          used_vector?: boolean | null
        }
        Update: {
          confidence_band?: string | null
          created_at?: string
          detected_intent?: string | null
          golden_id?: string
          id?: string
          intent_correct?: boolean | null
          latency_ms?: number | null
          ndcg_at_10?: number | null
          notes?: string | null
          precision_at_3?: number | null
          precision_at_5?: number | null
          query?: string
          raw_meta?: NonNullable<Json>
          reciprocal_rank?: number | null
          result_count?: number
          run_id?: string
          scored_at?: string | null
          scores?: NonNullable<Json>
          top_results?: NonNullable<Json>
          used_cohere?: boolean | null
          used_fallback?: boolean | null
          used_hyde?: boolean | null
          used_must_gate?: boolean | null
          used_podcast_pin?: boolean | null
          used_vector?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "search_benchmark_results_golden_id_fkey"
            columns: ["golden_id"]
            isOneToOne: false
            referencedRelation: "search_golden_queries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_benchmark_results_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "search_benchmark_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      search_benchmark_runs: {
        Row: {
          created_at: string
          created_by: string | null
          engine: string | null
          false_positive_rate: number | null
          id: string
          intent_accuracy: number | null
          label: string | null
          latency_p50: number | null
          latency_p95: number | null
          mrr: number | null
          ndcg_at_10: number | null
          notes: string | null
          precision_at_3: number | null
          precision_at_5: number | null
          query_count: number
          zero_result_rate: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          engine?: string | null
          false_positive_rate?: number | null
          id?: string
          intent_accuracy?: number | null
          label?: string | null
          latency_p50?: number | null
          latency_p95?: number | null
          mrr?: number | null
          ndcg_at_10?: number | null
          notes?: string | null
          precision_at_3?: number | null
          precision_at_5?: number | null
          query_count?: number
          zero_result_rate?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          engine?: string | null
          false_positive_rate?: number | null
          id?: string
          intent_accuracy?: number | null
          label?: string | null
          latency_p50?: number | null
          latency_p95?: number | null
          mrr?: number | null
          ndcg_at_10?: number | null
          notes?: string | null
          precision_at_3?: number | null
          precision_at_5?: number | null
          query_count?: number
          zero_result_rate?: number | null
        }
        Relationships: []
      }
      search_events: {
        Row: {
          anchor_episode_candidates: number | null
          catalog_anchors: NonNullable<Json>
          chunk_augmented_count: number
          confidence_band: string | null
          created_at: string
          degraded_for_latency: boolean | null
          fallback_used: boolean
          id: string
          natural_question: Json | null
          natural_question_fallback: boolean | null
          organization_pin_slug: string | null
          person_pin_slug: string | null
          podcast_pin_slug: string | null
          query: string
          reranked: boolean | null
          result_count: number
          semantic_used: boolean | null
          terms_count: number
          timestamp_match_count: number
          timing: Json | null
          topic_pin_slug: string | null
          user_id: string | null
          viewport_width: number | null
        }
        ComputedFields: never
        Insert: {
          anchor_episode_candidates?: number | null
          catalog_anchors?: NonNullable<Json>
          chunk_augmented_count?: number
          confidence_band?: string | null
          created_at?: string
          degraded_for_latency?: boolean | null
          fallback_used?: boolean
          id?: string
          natural_question?: Json | null
          natural_question_fallback?: boolean | null
          organization_pin_slug?: string | null
          person_pin_slug?: string | null
          podcast_pin_slug?: string | null
          query: string
          reranked?: boolean | null
          result_count?: number
          semantic_used?: boolean | null
          terms_count?: number
          timestamp_match_count?: number
          timing?: Json | null
          topic_pin_slug?: string | null
          user_id?: string | null
          viewport_width?: number | null
        }
        Update: {
          anchor_episode_candidates?: number | null
          catalog_anchors?: NonNullable<Json>
          chunk_augmented_count?: number
          confidence_band?: string | null
          created_at?: string
          degraded_for_latency?: boolean | null
          fallback_used?: boolean
          id?: string
          natural_question?: Json | null
          natural_question_fallback?: boolean | null
          organization_pin_slug?: string | null
          person_pin_slug?: string | null
          podcast_pin_slug?: string | null
          query?: string
          reranked?: boolean | null
          result_count?: number
          semantic_used?: boolean | null
          terms_count?: number
          timestamp_match_count?: number
          timing?: Json | null
          topic_pin_slug?: string | null
          user_id?: string | null
          viewport_width?: number | null
        }
        Relationships: []
      }
      search_external_demand_seeds: {
        Row: {
          active: boolean
          created_at: string
          expected_entity: string | null
          expected_intent: string | null
          id: string
          must_exclude: NonNullable<Json>
          must_include: NonNullable<Json>
          notes: string | null
          query: string
          query_type: string
          source: string
          updated_at: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          expected_entity?: string | null
          expected_intent?: string | null
          id?: string
          must_exclude?: NonNullable<Json>
          must_include?: NonNullable<Json>
          notes?: string | null
          query: string
          query_type?: string
          source?: string
          updated_at?: string
          weight?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          expected_entity?: string | null
          expected_intent?: string | null
          id?: string
          must_exclude?: NonNullable<Json>
          must_include?: NonNullable<Json>
          notes?: string | null
          query?: string
          query_type?: string
          source?: string
          updated_at?: string
          weight?: number
        }
        Relationships: []
      }
      search_golden_queries: {
        Row: {
          active: boolean
          created_at: string
          expected_entity: string | null
          expected_intent: string | null
          expected_podcast_slug: string | null
          id: string
          must_exclude: NonNullable<Json>
          must_include: NonNullable<Json>
          notes: string | null
          query: string
          query_type: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          expected_entity?: string | null
          expected_intent?: string | null
          expected_podcast_slug?: string | null
          id?: string
          must_exclude?: NonNullable<Json>
          must_include?: NonNullable<Json>
          notes?: string | null
          query: string
          query_type: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          expected_entity?: string | null
          expected_intent?: string | null
          expected_podcast_slug?: string | null
          id?: string
          must_exclude?: NonNullable<Json>
          must_include?: NonNullable<Json>
          notes?: string | null
          query?: string
          query_type?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      search_hyde_cache: {
        Row: {
          created_at: string
          embedding: string | null
          hyde_text: string
          q_norm: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          embedding?: string | null
          hyde_text: string
          q_norm: string
        }
        Update: {
          created_at?: string
          embedding?: string | null
          hyde_text?: string
          q_norm?: string
        }
        Relationships: []
      }
      search_quality_items: {
        Row: {
          attempts: number
          calibrate: boolean
          calibration: Json | null
          cost_usd: number
          created_at: string
          diagnostics: Json | null
          error: string | null
          id: string
          judgments: Json | null
          kind: string
          latency_ms: number | null
          lease_until: string | null
          metrics: Json | null
          query: string
          query_type: string | null
          results: Json | null
          run_id: string
          seed_episode_id: string | null
          source: string
          split: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          calibrate?: boolean
          calibration?: Json | null
          cost_usd?: number
          created_at?: string
          diagnostics?: Json | null
          error?: string | null
          id?: string
          judgments?: Json | null
          kind: string
          latency_ms?: number | null
          lease_until?: string | null
          metrics?: Json | null
          query: string
          query_type?: string | null
          results?: Json | null
          run_id: string
          seed_episode_id?: string | null
          source: string
          split: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          calibrate?: boolean
          calibration?: Json | null
          cost_usd?: number
          created_at?: string
          diagnostics?: Json | null
          error?: string | null
          id?: string
          judgments?: Json | null
          kind?: string
          latency_ms?: number | null
          lease_until?: string | null
          metrics?: Json | null
          query?: string
          query_type?: string | null
          results?: Json | null
          run_id?: string
          seed_episode_id?: string | null
          source?: string
          split?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "search_quality_items_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "search_quality_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      search_quality_runs: {
        Row: {
          calibration_model: string | null
          completed_at: string | null
          config: NonNullable<Json>
          cost_cap_usd: number
          cost_used_usd: number
          created_at: string
          id: string
          judge_model: string
          label: string
          metrics: Json | null
          ranking_version: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          calibration_model?: string | null
          completed_at?: string | null
          config?: NonNullable<Json>
          cost_cap_usd: number
          cost_used_usd?: number
          created_at?: string
          id?: string
          judge_model: string
          label: string
          metrics?: Json | null
          ranking_version?: number | null
          status?: string
        }
        Update: {
          calibration_model?: string | null
          completed_at?: string | null
          config?: NonNullable<Json>
          cost_cap_usd?: number
          cost_used_usd?: number
          created_at?: string
          id?: string
          judge_model?: string
          label?: string
          metrics?: Json | null
          ranking_version?: number | null
          status?: string
        }
        Relationships: []
      }
      search_query_cache: {
        Row: {
          created_at: string
          embedding: string | null
          hits: number
          q_norm: string
          rerank: Json | null
          rerank_updated_at: string | null
          understanding: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          embedding?: string | null
          hits?: number
          q_norm: string
          rerank?: Json | null
          rerank_updated_at?: string | null
          understanding?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          embedding?: string | null
          hits?: number
          q_norm?: string
          rerank?: Json | null
          rerank_updated_at?: string | null
          understanding?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      search_suggest_cache: {
        Row: {
          created_at: string
          hits: number
          prefix: string
          suggestions: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          hits?: number
          prefix: string
          suggestions?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          hits?: number
          prefix?: string
          suggestions?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      search_synonyms: {
        Row: {
          created_at: string
          id: string
          synonyms: string[]
          term: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          synonyms?: string[]
          term: string
        }
        Update: {
          created_at?: string
          id?: string
          synonyms?: string[]
          term?: string
        }
        Relationships: []
      }
      social_posts: {
        Row: {
          ai_model: string | null
          bookmarks: number | null
          content: string
          cost_usd: number | null
          created_at: string
          ctr: number | null
          engagement_rate: number | null
          episode_ids: string[]
          error: string | null
          follows: number | null
          hook_type: string | null
          id: string
          impressions: number | null
          likes: number | null
          link_clicks: number | null
          link_placement: string | null
          metadata: NonNullable<Json>
          metrics_refreshed_at: string | null
          parent_post_id: string | null
          platform: string
          platform_post_id: string | null
          platform_post_url: string | null
          podcast_ids: string[]
          post_type: string | null
          replies_count: number | null
          reposts: number | null
          score: number | null
          score_breakdown: Json | null
          slot_utc: string | null
          status: string
          trigger: string
        }
        ComputedFields: never
        Insert: {
          ai_model?: string | null
          bookmarks?: number | null
          content: string
          cost_usd?: number | null
          created_at?: string
          ctr?: number | null
          engagement_rate?: number | null
          episode_ids?: string[]
          error?: string | null
          follows?: number | null
          hook_type?: string | null
          id?: string
          impressions?: number | null
          likes?: number | null
          link_clicks?: number | null
          link_placement?: string | null
          metadata?: NonNullable<Json>
          metrics_refreshed_at?: string | null
          parent_post_id?: string | null
          platform: string
          platform_post_id?: string | null
          platform_post_url?: string | null
          podcast_ids?: string[]
          post_type?: string | null
          replies_count?: number | null
          reposts?: number | null
          score?: number | null
          score_breakdown?: Json | null
          slot_utc?: string | null
          status?: string
          trigger?: string
        }
        Update: {
          ai_model?: string | null
          bookmarks?: number | null
          content?: string
          cost_usd?: number | null
          created_at?: string
          ctr?: number | null
          engagement_rate?: number | null
          episode_ids?: string[]
          error?: string | null
          follows?: number | null
          hook_type?: string | null
          id?: string
          impressions?: number | null
          likes?: number | null
          link_clicks?: number | null
          link_placement?: string | null
          metadata?: NonNullable<Json>
          metrics_refreshed_at?: string | null
          parent_post_id?: string | null
          platform?: string
          platform_post_id?: string | null
          platform_post_url?: string | null
          podcast_ids?: string[]
          post_type?: string | null
          replies_count?: number | null
          reposts?: number | null
          score?: number | null
          score_breakdown?: Json | null
          slot_utc?: string | null
          status?: string
          trigger?: string
        }
        Relationships: []
      }
      suggested_taxonomy_items: {
        Row: {
          confidence: number
          created_at: string
          description_hu: string | null
          distinct_podcast_count: number
          episode_count: number
          id: string
          overlap_with_existing_categories: NonNullable<Json>
          overlap_with_existing_topics: NonNullable<Json>
          reason_hu: string | null
          reviewed_at: string | null
          sample_episode_ids: string[]
          sample_podcast_ids: string[]
          search_demand_score: number
          status: string
          suggested_name_hu: string
          suggested_slug: string
          type: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          description_hu?: string | null
          distinct_podcast_count?: number
          episode_count?: number
          id?: string
          overlap_with_existing_categories?: NonNullable<Json>
          overlap_with_existing_topics?: NonNullable<Json>
          reason_hu?: string | null
          reviewed_at?: string | null
          sample_episode_ids?: string[]
          sample_podcast_ids?: string[]
          search_demand_score?: number
          status?: string
          suggested_name_hu: string
          suggested_slug: string
          type: string
        }
        Update: {
          confidence?: number
          created_at?: string
          description_hu?: string | null
          distinct_podcast_count?: number
          episode_count?: number
          id?: string
          overlap_with_existing_categories?: NonNullable<Json>
          overlap_with_existing_topics?: NonNullable<Json>
          reason_hu?: string | null
          reviewed_at?: string | null
          sample_episode_ids?: string[]
          sample_podcast_ids?: string[]
          search_demand_score?: number
          status?: string
          suggested_name_hu?: string
          suggested_slug?: string
          type?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      taste_cards: {
        Row: {
          active: boolean
          archetype_tags: string[]
          card_embedding: string | null
          catalog_fit_score: number | null
          created_at: string
          format_tags: string[]
          hidden_embedding_prompt: string
          id: string
          image_url: string | null
          locale: string
          mood_tags: string[]
          primary_axis: string | null
          priority: number
          psych_tags: string[]
          secondary_axis: string | null
          sensitivity_level: string
          stage: string
          subtitle: string | null
          title: string
          top_episode_similarity: number | null
          topic_tags: string[]
          type: string
          updated_at: string
          validation_status: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          archetype_tags?: string[]
          card_embedding?: string | null
          catalog_fit_score?: number | null
          created_at?: string
          format_tags?: string[]
          hidden_embedding_prompt: string
          id?: string
          image_url?: string | null
          locale?: string
          mood_tags?: string[]
          primary_axis?: string | null
          priority?: number
          psych_tags?: string[]
          secondary_axis?: string | null
          sensitivity_level?: string
          stage?: string
          subtitle?: string | null
          title: string
          top_episode_similarity?: number | null
          topic_tags?: string[]
          type: string
          updated_at?: string
          validation_status?: string
        }
        Update: {
          active?: boolean
          archetype_tags?: string[]
          card_embedding?: string | null
          catalog_fit_score?: number | null
          created_at?: string
          format_tags?: string[]
          hidden_embedding_prompt?: string
          id?: string
          image_url?: string | null
          locale?: string
          mood_tags?: string[]
          primary_axis?: string | null
          priority?: number
          psych_tags?: string[]
          secondary_axis?: string | null
          sensitivity_level?: string
          stage?: string
          subtitle?: string | null
          title?: string
          top_episode_similarity?: number | null
          topic_tags?: string[]
          type?: string
          updated_at?: string
          validation_status?: string
        }
        Relationships: []
      }
      te_podiverzumod_shares: {
        Row: {
          aura_colors: string[]
          created_at: string
          expires_at: string | null
          id: string
          result_description: string
          result_subtitle: string | null
          result_title: string
          result_type: string
          share_id: string
          source_session_id: string | null
          tags: string[]
          view_count: number
        }
        ComputedFields: never
        Insert: {
          aura_colors?: string[]
          created_at?: string
          expires_at?: string | null
          id?: string
          result_description: string
          result_subtitle?: string | null
          result_title: string
          result_type: string
          share_id: string
          source_session_id?: string | null
          tags?: string[]
          view_count?: number
        }
        Update: {
          aura_colors?: string[]
          created_at?: string
          expires_at?: string | null
          id?: string
          result_description?: string
          result_subtitle?: string | null
          result_title?: string
          result_type?: string
          share_id?: string
          source_session_id?: string | null
          tags?: string[]
          view_count?: number
        }
        Relationships: []
      }
      token_df_cache: {
        Row: {
          computed_at: string
          df: number
          token: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          df: number
          token: string
        }
        Update: {
          computed_at?: string
          df?: number
          token?: string
        }
        Relationships: []
      }
      topic_aliases: {
        Row: {
          alias: string
          id: string
          normalized_alias: string
          topic_id: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          alias: string
          id?: string
          normalized_alias: string
          topic_id: string
          weight?: number
        }
        Update: {
          alias?: string
          id?: string
          normalized_alias?: string
          topic_id?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "topic_aliases_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_aliases_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "v_canonical_topic_aliases"
            referencedColumns: ["topic_id"]
          },
        ]
      }
      topic_cluster_staging: {
        Row: {
          avg_confidence: number
          canonical_label_hu: string
          cluster_method: string
          created_at: string
          episode_ids: string[]
          id: number
          member_labels: string[]
          slug: string
        }
        ComputedFields: never
        Insert: {
          avg_confidence?: number
          canonical_label_hu: string
          cluster_method?: string
          created_at?: string
          episode_ids: string[]
          id?: number
          member_labels?: string[]
          slug: string
        }
        Update: {
          avg_confidence?: number
          canonical_label_hu?: string
          cluster_method?: string
          created_at?: string
          episode_ids?: string[]
          id?: number
          member_labels?: string[]
          slug?: string
        }
        Relationships: []
      }
      topic_clusters: {
        Row: {
          canonical_label_hu: string
          cluster_method: string
          created_at: string
          description: string | null
          episode_count: number
          id: string
          is_indexable: boolean
          is_public: boolean
          member_labels: string[]
          redirect_person_id: string | null
          redirect_person_slug: string | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canonical_label_hu: string
          cluster_method?: string
          created_at?: string
          description?: string | null
          episode_count?: number
          id?: string
          is_indexable?: boolean
          is_public?: boolean
          member_labels?: string[]
          redirect_person_id?: string | null
          redirect_person_slug?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          canonical_label_hu?: string
          cluster_method?: string
          created_at?: string
          description?: string | null
          episode_count?: number
          id?: string
          is_indexable?: boolean
          is_public?: boolean
          member_labels?: string[]
          redirect_person_id?: string | null
          redirect_person_slug?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_clusters_redirect_person_id_fkey"
            columns: ["redirect_person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_figure_seed: {
        Row: {
          aliases: string[]
          created_at: string
          id: string
          name: string
          normalized_name: string
          notes: string | null
          origin: string | null
          short_label_hu: string | null
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          created_at?: string
          id?: string
          name: string
          normalized_name: string
          notes?: string | null
          origin?: string | null
          short_label_hu?: string | null
        }
        Update: {
          aliases?: string[]
          created_at?: string
          id?: string
          name?: string
          normalized_name?: string
          notes?: string | null
          origin?: string | null
          short_label_hu?: string | null
        }
        Relationships: []
      }
      topic_hubs: {
        Row: {
          accent_hsl: string | null
          active: boolean
          aliases: string[]
          appearance_stats: NonNullable<Json>
          bio: string | null
          category: string | null
          cost_usd: number | null
          created_at: string
          description: string | null
          episode_ids: string[]
          episodes_summary: string | null
          featured_episode_ids: string[]
          generated_at: string | null
          id: string
          model: string | null
          slug: string
          sort_order: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent_hsl?: string | null
          active?: boolean
          aliases?: string[]
          appearance_stats?: NonNullable<Json>
          bio?: string | null
          category?: string | null
          cost_usd?: number | null
          created_at?: string
          description?: string | null
          episode_ids?: string[]
          episodes_summary?: string | null
          featured_episode_ids?: string[]
          generated_at?: string | null
          id?: string
          model?: string | null
          slug: string
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          accent_hsl?: string | null
          active?: boolean
          aliases?: string[]
          appearance_stats?: NonNullable<Json>
          bio?: string | null
          category?: string | null
          cost_usd?: number | null
          created_at?: string
          description?: string | null
          episode_ids?: string[]
          episodes_summary?: string | null
          featured_episode_ids?: string[]
          generated_at?: string | null
          id?: string
          model?: string | null
          slug?: string
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      topic_retry_reset_log: {
        Row: {
          episode_id: string
          old_status: string
          reset_at: string
          reset_batch: string
        }
        ComputedFields: never
        Insert: {
          episode_id: string
          old_status: string
          reset_at?: string
          reset_batch: string
        }
        Update: {
          episode_id?: string
          old_status?: string
          reset_at?: string
          reset_batch?: string
        }
        Relationships: []
      }
      topics: {
        Row: {
          content_generated_at: string | null
          created_at: string
          description: string | null
          domain: string | null
          episode_count: number
          faqs: NonNullable<Json>
          h1: string | null
          id: string
          intro_long_hu: string | null
          intro_text: string | null
          is_indexable: boolean
          is_public: boolean
          min_evidence_score: number
          name: string
          negative_hints: string[]
          parent_topic_id: string | null
          podcast_count: number
          positive_hints: string[]
          priority: number
          seo_description: string | null
          seo_title: string | null
          short_name: string | null
          slug: string
          sort_order: number
          topic_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_generated_at?: string | null
          created_at?: string
          description?: string | null
          domain?: string | null
          episode_count?: number
          faqs?: NonNullable<Json>
          h1?: string | null
          id?: string
          intro_long_hu?: string | null
          intro_text?: string | null
          is_indexable?: boolean
          is_public?: boolean
          min_evidence_score?: number
          name: string
          negative_hints?: string[]
          parent_topic_id?: string | null
          podcast_count?: number
          positive_hints?: string[]
          priority?: number
          seo_description?: string | null
          seo_title?: string | null
          short_name?: string | null
          slug: string
          sort_order?: number
          topic_type?: string
          updated_at?: string
        }
        Update: {
          content_generated_at?: string | null
          created_at?: string
          description?: string | null
          domain?: string | null
          episode_count?: number
          faqs?: NonNullable<Json>
          h1?: string | null
          id?: string
          intro_long_hu?: string | null
          intro_text?: string | null
          is_indexable?: boolean
          is_public?: boolean
          min_evidence_score?: number
          name?: string
          negative_hints?: string[]
          parent_topic_id?: string | null
          podcast_count?: number
          positive_hints?: string[]
          priority?: number
          seo_description?: string | null
          seo_title?: string | null
          short_name?: string | null
          slug?: string
          sort_order?: number
          topic_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topics_parent_topic_id_fkey"
            columns: ["parent_topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topics_parent_topic_id_fkey"
            columns: ["parent_topic_id"]
            isOneToOne: false
            referencedRelation: "v_canonical_topic_aliases"
            referencedColumns: ["topic_id"]
          },
        ]
      }
      trendradar_attribution_log: {
        Row: {
          action: string
          created_at: string
          detail: NonNullable<Json>
          episode_id: string | null
          id: number
          link_id: string | null
          milestone_hours: number
          milestone_id: number | null
          observed_at: string | null
          podcast_id: string | null
          view_count: number | null
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          detail?: NonNullable<Json>
          episode_id?: string | null
          id?: number
          link_id?: string | null
          milestone_hours: number
          milestone_id?: number | null
          observed_at?: string | null
          podcast_id?: string | null
          view_count?: number | null
          youtube_video_id: string
        }
        Update: {
          action?: string
          created_at?: string
          detail?: NonNullable<Json>
          episode_id?: string | null
          id?: number
          link_id?: string | null
          milestone_hours?: number
          milestone_id?: number | null
          observed_at?: string | null
          podcast_id?: string | null
          view_count?: number | null
          youtube_video_id?: string
        }
        Relationships: []
      }
      trendradar_channel_watch: {
        Row: {
          active: boolean
          added_at: string
          bad_signature_count: number
          callback_token: string
          deactivated_at: string | null
          feed_baselined: boolean
          feed_claimed_until: string | null
          feed_etag: string | null
          feed_fail_count: number
          feed_last_checked_at: string | null
          feed_last_error: string | null
          feed_last_modified: string | null
          feed_last_status: number | null
          feed_last_success_at: string | null
          feed_next_check_at: string
          hub_secret: string
          last_notification_at: string | null
          notif_count: number
          podcast_count: number
          reactivated_at: string | null
          sub_accepted_at: string | null
          sub_attempts: number
          sub_claimed_until: string | null
          sub_http_status: number | null
          sub_last_error: string | null
          sub_lease_expires_at: string | null
          sub_lease_seconds: number | null
          sub_next_attempt_at: string
          sub_prev_status: string | null
          sub_request_gen: number
          sub_requested_at: string | null
          sub_status: string
          sub_verified_at: string | null
          sub_verified_gen: number
          sub_verify_count: number
          topic_url: string
          updated_at: string
          uploads_checked_at: string | null
          uploads_claimed_until: string | null
          uploads_fail_count: number
          uploads_next_at: string
          uploads_page_token: string | null
          uploads_pages_done: number
          uploads_reconcile_needed: boolean
          uploads_reconcile_started_at: string | null
          youtube_channel_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          added_at?: string
          bad_signature_count?: number
          callback_token?: string
          deactivated_at?: string | null
          feed_baselined?: boolean
          feed_claimed_until?: string | null
          feed_etag?: string | null
          feed_fail_count?: number
          feed_last_checked_at?: string | null
          feed_last_error?: string | null
          feed_last_modified?: string | null
          feed_last_status?: number | null
          feed_last_success_at?: string | null
          feed_next_check_at?: string
          hub_secret?: string
          last_notification_at?: string | null
          notif_count?: number
          podcast_count?: number
          reactivated_at?: string | null
          sub_accepted_at?: string | null
          sub_attempts?: number
          sub_claimed_until?: string | null
          sub_http_status?: number | null
          sub_last_error?: string | null
          sub_lease_expires_at?: string | null
          sub_lease_seconds?: number | null
          sub_next_attempt_at?: string
          sub_prev_status?: string | null
          sub_request_gen?: number
          sub_requested_at?: string | null
          sub_status?: string
          sub_verified_at?: string | null
          sub_verified_gen?: number
          sub_verify_count?: number
          topic_url: string
          updated_at?: string
          uploads_checked_at?: string | null
          uploads_claimed_until?: string | null
          uploads_fail_count?: number
          uploads_next_at?: string
          uploads_page_token?: string | null
          uploads_pages_done?: number
          uploads_reconcile_needed?: boolean
          uploads_reconcile_started_at?: string | null
          youtube_channel_id: string
        }
        Update: {
          active?: boolean
          added_at?: string
          bad_signature_count?: number
          callback_token?: string
          deactivated_at?: string | null
          feed_baselined?: boolean
          feed_claimed_until?: string | null
          feed_etag?: string | null
          feed_fail_count?: number
          feed_last_checked_at?: string | null
          feed_last_error?: string | null
          feed_last_modified?: string | null
          feed_last_status?: number | null
          feed_last_success_at?: string | null
          feed_next_check_at?: string
          hub_secret?: string
          last_notification_at?: string | null
          notif_count?: number
          podcast_count?: number
          reactivated_at?: string | null
          sub_accepted_at?: string | null
          sub_attempts?: number
          sub_claimed_until?: string | null
          sub_http_status?: number | null
          sub_last_error?: string | null
          sub_lease_expires_at?: string | null
          sub_lease_seconds?: number | null
          sub_next_attempt_at?: string
          sub_prev_status?: string | null
          sub_request_gen?: number
          sub_requested_at?: string | null
          sub_status?: string
          sub_verified_at?: string | null
          sub_verified_gen?: number
          sub_verify_count?: number
          topic_url?: string
          updated_at?: string
          uploads_checked_at?: string | null
          uploads_claimed_until?: string | null
          uploads_fail_count?: number
          uploads_next_at?: string
          uploads_page_token?: string | null
          uploads_pages_done?: number
          uploads_reconcile_needed?: boolean
          uploads_reconcile_started_at?: string | null
          youtube_channel_id?: string
        }
        Relationships: []
      }
      trendradar_clock_revisions: {
        Row: {
          created_at: string
          id: number
          new_clock_source: string | null
          new_published_at: string
          old_clock_source: string | null
          old_published_at: string
          revision: number
          superseded_checkpoints: number
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          new_clock_source?: string | null
          new_published_at: string
          old_clock_source?: string | null
          old_published_at: string
          revision: number
          superseded_checkpoints?: number
          youtube_video_id: string
        }
        Update: {
          created_at?: string
          id?: number
          new_clock_source?: string | null
          new_published_at?: string
          old_clock_source?: string | null
          old_published_at?: string
          revision?: number
          superseded_checkpoints?: number
          youtube_video_id?: string
        }
        Relationships: []
      }
      trendradar_daily_editions: {
        Row: {
          content_hash: string
          payload: NonNullable<Json>
          publication_day: string
          revision: number
          saved_at: string
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          payload: NonNullable<Json>
          publication_day: string
          revision: number
          saved_at?: string
        }
        Update: {
          content_hash?: string
          payload?: NonNullable<Json>
          publication_day?: string
          revision?: number
          saved_at?: string
        }
        Relationships: []
      }
      trendradar_discovery_quota: {
        Row: {
          blocked_reason: string | null
          metadata_units: number
          quota_day: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_reason?: string | null
          metadata_units?: number
          quota_day: string
          updated_at?: string
        }
        Update: {
          blocked_reason?: string | null
          metadata_units?: number
          quota_day?: string
          updated_at?: string
        }
        Relationships: []
      }
      trendradar_milestones: {
        Row: {
          attempts: number
          claim_token: string | null
          claimed_until: string | null
          created_at: string
          due_at: string
          episode_id: string
          id: number
          last_attempt_at: string | null
          last_reason: string | null
          milestone_hours: number
          observed_at: string | null
          podcast_id: string
          provenance: string | null
          published_at: string
          status: string
          updated_at: string
          view_count: number | null
          youtube_channel_id: string
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claim_token?: string | null
          claimed_until?: string | null
          created_at?: string
          due_at: string
          episode_id: string
          id?: number
          last_attempt_at?: string | null
          last_reason?: string | null
          milestone_hours: number
          observed_at?: string | null
          podcast_id: string
          provenance?: string | null
          published_at: string
          status?: string
          updated_at?: string
          view_count?: number | null
          youtube_channel_id: string
          youtube_video_id: string
        }
        Update: {
          attempts?: number
          claim_token?: string | null
          claimed_until?: string | null
          created_at?: string
          due_at?: string
          episode_id?: string
          id?: number
          last_attempt_at?: string | null
          last_reason?: string | null
          milestone_hours?: number
          observed_at?: string | null
          podcast_id?: string
          provenance?: string | null
          published_at?: string
          status?: string
          updated_at?: string
          view_count?: number | null
          youtube_channel_id?: string
          youtube_video_id?: string
        }
        Relationships: []
      }
      trendradar_review_audit: {
        Row: {
          action: string
          actor_id: string | null
          actor_role: string
          after_state: NonNullable<Json>
          before_state: Json | null
          created_at: string
          id: number
          reason: string
          target_id: string
          target_kind: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_role: string
          after_state: NonNullable<Json>
          before_state?: Json | null
          created_at?: string
          id?: never
          reason: string
          target_id: string
          target_kind: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_role?: string
          after_state?: NonNullable<Json>
          before_state?: Json | null
          created_at?: string
          id?: never
          reason?: string
          target_id?: string
          target_kind?: string
        }
        Relationships: []
      }
      trendradar_run_slot_attempts: {
        Row: {
          attempt: number
          attempt_token: string
          dispatched_at: string | null
          error: string | null
          finished_at: string | null
          pipeline_run_id: string | null
          request_id: number | null
          runner: string
          scheduled_for: string
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempt: number
          attempt_token: string
          dispatched_at?: string | null
          error?: string | null
          finished_at?: string | null
          pipeline_run_id?: string | null
          request_id?: number | null
          runner: string
          scheduled_for: string
          started_at?: string | null
          status: string
        }
        Update: {
          attempt?: number
          attempt_token?: string
          dispatched_at?: string | null
          error?: string | null
          finished_at?: string | null
          pipeline_run_id?: string | null
          request_id?: number | null
          runner?: string
          scheduled_for?: string
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "trendradar_run_slot_attempts_runner_scheduled_for_fkey"
            columns: ["runner", "scheduled_for"]
            isOneToOne: false
            referencedRelation: "trendradar_run_slots"
            referencedColumns: ["runner", "scheduled_for"]
          },
        ]
      }
      trendradar_run_slots: {
        Row: {
          attempt_token: string | null
          attempts: number
          completed_at: string | null
          created_at: string
          first_started_at: string | null
          last_error: string | null
          last_started_at: string | null
          lease_until: string | null
          next_attempt_at: string
          runner: string
          scheduled_for: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_token?: string | null
          attempts?: number
          completed_at?: string | null
          created_at?: string
          first_started_at?: string | null
          last_error?: string | null
          last_started_at?: string | null
          lease_until?: string | null
          next_attempt_at: string
          runner: string
          scheduled_for: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempt_token?: string | null
          attempts?: number
          completed_at?: string | null
          created_at?: string
          first_started_at?: string | null
          last_error?: string | null
          last_started_at?: string | null
          lease_until?: string | null
          next_attempt_at?: string
          runner?: string
          scheduled_for?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      trendradar_series_rules: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          hungarian_evidence: string
          id: string
          match_kind: string
          playlist_id: string | null
          podcast_id: string
          revision: number
          series_title: string
          source_quote: string
          source_url: string
          title_marker: string | null
          updated_at: string
          updated_by: string | null
          youtube_channel_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          hungarian_evidence: string
          id?: string
          match_kind: string
          playlist_id?: string | null
          podcast_id: string
          revision?: number
          series_title: string
          source_quote: string
          source_url: string
          title_marker?: string | null
          updated_at?: string
          updated_by?: string | null
          youtube_channel_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          hungarian_evidence?: string
          id?: string
          match_kind?: string
          playlist_id?: string | null
          podcast_id?: string
          revision?: number
          series_title?: string
          source_quote?: string
          source_url?: string
          title_marker?: string | null
          updated_at?: string
          updated_by?: string | null
          youtube_channel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trendradar_series_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_series_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_series_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trendradar_series_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_series_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_series_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      trendradar_video_inventory: {
        Row: {
          actual_end_at: string | null
          actual_start_at: string | null
          attributed_at: string | null
          attributed_episode_id: string | null
          attributed_link_id: string | null
          attributed_podcast_id: string | null
          clock_revision: number
          clock_source: string | null
          content_class: string
          deleted_hint_at: string | null
          duration_seconds: number | null
          feed_published_at: string | null
          feed_title: string | null
          feed_updated_at: string | null
          first_seen_at: string
          first_seen_source: string
          last_seen_at: string
          live_broadcast_content: string | null
          privacy_status: string | null
          published_at: string | null
          recheck_count: number
          recheck_needed: boolean
          reopen_count: number
          scheduled_start_at: string | null
          seen_count: number
          short_hint: boolean | null
          snippet_published_at: string | null
          title: string | null
          updated_at: string
          verified_at: string | null
          verify_attempts: number
          verify_claimed_until: string | null
          verify_next_at: string
          verify_reason: string | null
          verify_state: string
          video_kind: string | null
          youtube_channel_id: string
          youtube_video_id: string
          trendradar_video_block_reason_v1: string | null
          trendradar_video_fingerprint_v1: string | null
        }
        ComputedFields:
          | "trendradar_video_block_reason_v1"
          | "trendradar_video_fingerprint_v1"
        Insert: {
          actual_end_at?: string | null
          actual_start_at?: string | null
          attributed_at?: string | null
          attributed_episode_id?: string | null
          attributed_link_id?: string | null
          attributed_podcast_id?: string | null
          clock_revision?: number
          clock_source?: string | null
          content_class?: string
          deleted_hint_at?: string | null
          duration_seconds?: number | null
          feed_published_at?: string | null
          feed_title?: string | null
          feed_updated_at?: string | null
          first_seen_at?: string
          first_seen_source: string
          last_seen_at?: string
          live_broadcast_content?: string | null
          privacy_status?: string | null
          published_at?: string | null
          recheck_count?: number
          recheck_needed?: boolean
          reopen_count?: number
          scheduled_start_at?: string | null
          seen_count?: number
          short_hint?: boolean | null
          snippet_published_at?: string | null
          title?: string | null
          updated_at?: string
          verified_at?: string | null
          verify_attempts?: number
          verify_claimed_until?: string | null
          verify_next_at?: string
          verify_reason?: string | null
          verify_state?: string
          video_kind?: string | null
          youtube_channel_id: string
          youtube_video_id: string
        }
        Update: {
          actual_end_at?: string | null
          actual_start_at?: string | null
          attributed_at?: string | null
          attributed_episode_id?: string | null
          attributed_link_id?: string | null
          attributed_podcast_id?: string | null
          clock_revision?: number
          clock_source?: string | null
          content_class?: string
          deleted_hint_at?: string | null
          duration_seconds?: number | null
          feed_published_at?: string | null
          feed_title?: string | null
          feed_updated_at?: string | null
          first_seen_at?: string
          first_seen_source?: string
          last_seen_at?: string
          live_broadcast_content?: string | null
          privacy_status?: string | null
          published_at?: string | null
          recheck_count?: number
          recheck_needed?: boolean
          reopen_count?: number
          scheduled_start_at?: string | null
          seen_count?: number
          short_hint?: boolean | null
          snippet_published_at?: string | null
          title?: string | null
          updated_at?: string
          verified_at?: string | null
          verify_attempts?: number
          verify_claimed_until?: string | null
          verify_next_at?: string
          verify_reason?: string | null
          verify_state?: string
          video_kind?: string | null
          youtube_channel_id?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trendradar_video_inventory_youtube_channel_id_fkey"
            columns: ["youtube_channel_id"]
            isOneToOne: false
            referencedRelation: "trendradar_channel_watch"
            referencedColumns: ["youtube_channel_id"]
          },
        ]
      }
      trendradar_video_observations: {
        Row: {
          attempts: number
          claim_token: string | null
          claimed_until: string | null
          created_at: string
          due_at: string
          id: number
          last_attempt_at: string | null
          last_reason: string | null
          milestone_hours: number
          observed_at: string | null
          promoted_at: string | null
          promoted_link_published_at: string | null
          promoted_milestone_id: number | null
          promotion_state: string | null
          provenance: string | null
          published_at: string
          status: string
          updated_at: string
          view_count: number | null
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claim_token?: string | null
          claimed_until?: string | null
          created_at?: string
          due_at: string
          id?: number
          last_attempt_at?: string | null
          last_reason?: string | null
          milestone_hours: number
          observed_at?: string | null
          promoted_at?: string | null
          promoted_link_published_at?: string | null
          promoted_milestone_id?: number | null
          promotion_state?: string | null
          provenance?: string | null
          published_at: string
          status?: string
          updated_at?: string
          view_count?: number | null
          youtube_video_id: string
        }
        Update: {
          attempts?: number
          claim_token?: string | null
          claimed_until?: string | null
          created_at?: string
          due_at?: string
          id?: number
          last_attempt_at?: string | null
          last_reason?: string | null
          milestone_hours?: number
          observed_at?: string | null
          promoted_at?: string | null
          promoted_link_published_at?: string | null
          promoted_milestone_id?: number | null
          promotion_state?: string | null
          provenance?: string | null
          published_at?: string
          status?: string
          updated_at?: string
          view_count?: number | null
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trendradar_video_observations_youtube_video_id_fkey"
            columns: ["youtube_video_id"]
            isOneToOne: false
            referencedRelation: "trendradar_verified_video_episodes_v1"
            referencedColumns: ["youtube_video_id"]
          },
          {
            foreignKeyName: "trendradar_video_observations_youtube_video_id_fkey"
            columns: ["youtube_video_id"]
            isOneToOne: false
            referencedRelation: "trendradar_video_inventory"
            referencedColumns: ["youtube_video_id"]
          },
        ]
      }
      trendradar_video_reviews: {
        Row: {
          evidence: NonNullable<Json>
          id: string
          metadata_fingerprint: string | null
          podcast_id: string | null
          reason: string
          reviewed_at: string | null
          reviewed_by: string | null
          revision: number
          rule_id: string | null
          rule_revision: number | null
          status: string
          updated_at: string
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          evidence?: NonNullable<Json>
          id?: string
          metadata_fingerprint?: string | null
          podcast_id?: string | null
          reason?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          revision?: number
          rule_id?: string | null
          rule_revision?: number | null
          status?: string
          updated_at?: string
          youtube_video_id: string
        }
        Update: {
          evidence?: NonNullable<Json>
          id?: string
          metadata_fingerprint?: string | null
          podcast_id?: string | null
          reason?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          revision?: number
          rule_id?: string | null
          rule_revision?: number | null
          status?: string
          updated_at?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "trendradar_series_rules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_youtube_video_id_fkey"
            columns: ["youtube_video_id"]
            isOneToOne: true
            referencedRelation: "trendradar_verified_video_episodes_v1"
            referencedColumns: ["youtube_video_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_youtube_video_id_fkey"
            columns: ["youtube_video_id"]
            isOneToOne: true
            referencedRelation: "trendradar_video_inventory"
            referencedColumns: ["youtube_video_id"]
          },
        ]
      }
      trendradar_youtube_view_snapshots: {
        Row: {
          episode_id: string
          id: number
          observed_at: string
          observed_on: string
          podcast_id: string
          view_count: number
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          episode_id: string
          id?: number
          observed_at?: string
          observed_on?: string
          podcast_id: string
          view_count: number
          youtube_video_id: string
        }
        Update: {
          episode_id?: string
          id?: number
          observed_at?: string
          observed_on?: string
          podcast_id?: string
          view_count?: number
          youtube_video_id?: string
        }
        Relationships: []
      }
      user_episode_interactions: {
        Row: {
          created_at: string
          episode_id: string
          id: string
          kind: string
          source: string | null
          user_id: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id: string
          id?: string
          kind: string
          source?: string | null
          user_id: string
          weight: number
        }
        Update: {
          created_at?: string
          episode_id?: string
          id?: string
          kind?: string
          source?: string | null
          user_id?: string
          weight?: number
        }
        Relationships: []
      }
      user_episode_marks: {
        Row: {
          created_at: string
          episode_id: string
          id: string
          mark_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          episode_id: string
          id?: string
          mark_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          episode_id?: string
          id?: string
          mark_type?: string
          user_id?: string
        }
        Relationships: []
      }
      user_listen_history: {
        Row: {
          episode_id: string
          id: string
          played_at: string
          progress_seconds: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          episode_id: string
          id?: string
          played_at?: string
          progress_seconds?: number
          user_id: string
        }
        Update: {
          episode_id?: string
          id?: string
          played_at?: string
          progress_seconds?: number
          user_id?: string
        }
        Relationships: []
      }
      user_podcast_follows: {
        Row: {
          created_at: string
          id: string
          last_notified_at: string | null
          podcast_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_notified_at?: string | null
          podcast_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_notified_at?: string | null
          podcast_id?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      watchdog_events: {
        Row: {
          auto_paused: boolean
          created_at: string
          detail: NonNullable<Json>
          dry_run: boolean
          id: string
          reason: string
          resolved_at: string | null
          resolved_by: string | null
          resolved_note: string | null
          rule: string
          runner: string
          severity: string
        }
        ComputedFields: never
        Insert: {
          auto_paused?: boolean
          created_at?: string
          detail?: NonNullable<Json>
          dry_run?: boolean
          id?: string
          reason: string
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_note?: string | null
          rule: string
          runner: string
          severity: string
        }
        Update: {
          auto_paused?: boolean
          created_at?: string
          detail?: NonNullable<Json>
          dry_run?: boolean
          id?: string
          reason?: string
          resolved_at?: string | null
          resolved_by?: string | null
          resolved_note?: string | null
          rule?: string
          runner?: string
          severity?: string
        }
        Relationships: []
      }
      wiki_safe_match_log: {
        Row: {
          applied: boolean
          before: Json | null
          candidate: Json | null
          created_at: string
          decision: string
          entity_id: string
          entity_kind: string
          entity_name: string | null
          id: number
          policy_version: string
          reason: string | null
          reverted_at: string | null
          run_id: string
        }
        ComputedFields: never
        Insert: {
          applied?: boolean
          before?: Json | null
          candidate?: Json | null
          created_at?: string
          decision: string
          entity_id: string
          entity_kind: string
          entity_name?: string | null
          id?: number
          policy_version: string
          reason?: string | null
          reverted_at?: string | null
          run_id: string
        }
        Update: {
          applied?: boolean
          before?: Json | null
          candidate?: Json | null
          created_at?: string
          decision?: string
          entity_id?: string
          entity_kind?: string
          entity_name?: string | null
          id?: number
          policy_version?: string
          reason?: string | null
          reverted_at?: string | null
          run_id?: string
        }
        Relationships: []
      }
      youtube_caption_cache: {
        Row: {
          duration_seconds: number | null
          error_message: string | null
          fetched_at: string
          is_generated: boolean | null
          language: string | null
          segments: Json | null
          source: string
          status: string
          transcript: string | null
          transcript_chars: number
          updated_at: string
          via: string | null
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          duration_seconds?: number | null
          error_message?: string | null
          fetched_at?: string
          is_generated?: boolean | null
          language?: string | null
          segments?: Json | null
          source?: string
          status?: string
          transcript?: string | null
          transcript_chars?: number
          updated_at?: string
          via?: string | null
          youtube_video_id: string
        }
        Update: {
          duration_seconds?: number | null
          error_message?: string | null
          fetched_at?: string
          is_generated?: boolean | null
          language?: string | null
          segments?: Json | null
          source?: string
          status?: string
          transcript?: string | null
          transcript_chars?: number
          updated_at?: string
          via?: string | null
          youtube_video_id?: string
        }
        Relationships: []
      }
      youtube_channel_stats: {
        Row: {
          channel_id: string
          created_at: string
          id: string
          snapshot_at: string
          subscriber_count: number | null
          video_count: number | null
          view_count: number | null
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          created_at?: string
          id?: string
          snapshot_at?: string
          subscriber_count?: number | null
          video_count?: number | null
          view_count?: number | null
        }
        Update: {
          channel_id?: string
          created_at?: string
          id?: string
          snapshot_at?: string
          subscriber_count?: number | null
          video_count?: number | null
          view_count?: number | null
        }
        Relationships: []
      }
      youtube_episode_pair_claims: {
        Row: {
          claimed_at: string
          claimed_until: string
          podcast_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          claimed_until: string
          podcast_id: string
        }
        Update: {
          claimed_at?: string
          claimed_until?: string
          podcast_id?: string
        }
        Relationships: []
      }
      youtube_scout_run_lease: {
        Row: {
          acquired_at: string | null
          id: boolean
          locked_until: string
          owner: string | null
        }
        ComputedFields: never
        Insert: {
          acquired_at?: string | null
          id?: boolean
          locked_until: string
          owner?: string | null
        }
        Update: {
          acquired_at?: string | null
          id?: boolean
          locked_until?: string
          owner?: string | null
        }
        Relationships: []
      }
      youtube_transcript_attempts: {
        Row: {
          attempted_at: string
          cost_usd: number
          episode_id: string
          error_message: string | null
          match_policy: string
          match_score: number | null
          podcast_id: string
          status: string
          transcript_chars: number | null
          updated_at: string
          youtube_video_id: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          cost_usd?: number
          episode_id: string
          error_message?: string | null
          match_policy?: string
          match_score?: number | null
          podcast_id: string
          status: string
          transcript_chars?: number | null
          updated_at?: string
          youtube_video_id: string
        }
        Update: {
          attempted_at?: string
          cost_usd?: number
          episode_id?: string
          error_message?: string | null
          match_policy?: string
          match_score?: number | null
          podcast_id?: string
          status?: string
          transcript_chars?: number | null
          updated_at?: string
          youtube_video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "youtube_transcript_attempts_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_transcript_attempts_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "youtube_transcript_attempts_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "youtube_transcript_attempts_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "youtube_transcript_attempts_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "youtube_transcript_attempts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "youtube_transcript_attempts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "youtube_transcript_attempts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "youtube_transcript_attempts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "youtube_transcript_attempts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "youtube_transcript_attempts_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
    }
    Views: {
      episode_answers_public: {
        Row: {
          anchor: string | null
          answer: string | null
          content_version: string | null
          end_sec: number | null
          episode_id: string | null
          id: string | null
          pilot_group: string | null
          position: number | null
          question: string | null
          sensitive_domain: string | null
          speaker: string | null
          start_sec: number | null
          timestamp_status: string | null
          youtube_video_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "episode_answers_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episode_answers_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_answers_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_answers_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "episode_answers_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
        ]
      }
      mv_homepage_evergreen: {
        Row: {
          ai_summary: string | null
          audio_url: string | null
          description: string | null
          display_title: string | null
          episode_id: string | null
          featured: boolean | null
          pod_rank: number | null
          podcast_category: string | null
          podcast_display_title: string | null
          podcast_id: string | null
          podcast_image_url: string | null
          podcast_slug: string | null
          podcast_title: string | null
          podiverzum_rank: number | null
          published_at: string | null
          rank_label: string | null
          rss_status: string | null
          slug: string | null
          summary: string | null
          title: string | null
          topics: string[] | null
          youtube_view_count: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      mv_homepage_feed: {
        Row: {
          audio_url: string | null
          description: string | null
          display_title: string | null
          episode_id: string | null
          featured: boolean | null
          featured_rank: number | null
          freshness_bucket: string | null
          pod_rank: number | null
          podcast_category: string | null
          podcast_display_title: string | null
          podcast_id: string | null
          podcast_image_url: string | null
          podcast_slug: string | null
          podcast_title: string | null
          podiverzum_rank: number | null
          published_at: string | null
          rank_label: string | null
          rss_status: string | null
          slug: string | null
          summary: string | null
          title: string | null
          topics: string[] | null
        }
        ComputedFields: never
        Relationships: []
      }
      person_activation_status_view: {
        Row: {
          activation_reason: string | null
          activation_status: string | null
          ai_recommended_action: string | null
          ai_review_status: string | null
          confidence: number | null
          distinct_podcast_count: number | null
          episode_count: number | null
          guest_count: number | null
          host_count: number | null
          id: string | null
          is_indexable: boolean | null
          is_public: boolean | null
          latest_episode_at: string | null
          mentioned_count: number | null
          name: string | null
          slug: string | null
          strong_mention_count: number | null
          subject_count: number | null
          wikipedia_match_status: string | null
        }
        ComputedFields: never
        Insert: {
          activation_reason?: string | null
          activation_status?: string | null
          ai_recommended_action?: string | null
          ai_review_status?: string | null
          confidence?: number | null
          distinct_podcast_count?: number | null
          episode_count?: number | null
          guest_count?: number | null
          host_count?: number | null
          id?: string | null
          is_indexable?: boolean | null
          is_public?: boolean | null
          latest_episode_at?: string | null
          mentioned_count?: number | null
          name?: string | null
          slug?: string | null
          strong_mention_count?: number | null
          subject_count?: number | null
          wikipedia_match_status?: string | null
        }
        Update: {
          activation_reason?: string | null
          activation_status?: string | null
          ai_recommended_action?: string | null
          ai_review_status?: string | null
          confidence?: number | null
          distinct_podcast_count?: number | null
          episode_count?: number | null
          guest_count?: number | null
          host_count?: number | null
          id?: string | null
          is_indexable?: boolean | null
          is_public?: boolean | null
          latest_episode_at?: string | null
          mentioned_count?: number | null
          name?: string | null
          slug?: string | null
          strong_mention_count?: number | null
          subject_count?: number | null
          wikipedia_match_status?: string | null
        }
        Relationships: []
      }
      person_ai_action_queue_view: {
        Row: {
          activation_status: string | null
          ai_recommended_action: string | null
          ai_review_confidence: number | null
          ai_review_flags: string[] | null
          ai_review_status: string | null
          ai_review_summary: string | null
          distinct_podcast_count: number | null
          episode_count: number | null
          id: string | null
          name: string | null
          slug: string | null
          strong_mention_count: number | null
        }
        ComputedFields: never
        Insert: {
          activation_status?: string | null
          ai_recommended_action?: string | null
          ai_review_confidence?: number | null
          ai_review_flags?: string[] | null
          ai_review_status?: string | null
          ai_review_summary?: string | null
          distinct_podcast_count?: number | null
          episode_count?: number | null
          id?: string | null
          name?: string | null
          slug?: string | null
          strong_mention_count?: number | null
        }
        Update: {
          activation_status?: string | null
          ai_recommended_action?: string | null
          ai_review_confidence?: number | null
          ai_review_flags?: string[] | null
          ai_review_status?: string | null
          ai_review_summary?: string | null
          distinct_podcast_count?: number | null
          episode_count?: number | null
          id?: string | null
          name?: string | null
          slug?: string | null
          strong_mention_count?: number | null
        }
        Relationships: []
      }
      person_ai_duplicate_candidates_view: {
        Row: {
          ai_duplicate_of_person_id: string | null
          ai_review_confidence: number | null
          ai_review_summary: string | null
          id: string | null
          name: string | null
          slug: string | null
        }
        ComputedFields: never
        Insert: {
          ai_duplicate_of_person_id?: string | null
          ai_review_confidence?: number | null
          ai_review_summary?: string | null
          id?: string | null
          name?: string | null
          slug?: string | null
        }
        Update: {
          ai_duplicate_of_person_id?: string | null
          ai_review_confidence?: number | null
          ai_review_summary?: string | null
          id?: string | null
          name?: string | null
          slug?: string | null
        }
        Relationships: []
      }
      person_ai_review_summary_view: {
        Row: {
          duplicate_candidates: number | null
          needs_human_review: number | null
          pending: number | null
          recommended_hide: number | null
          recommended_keep_indexable: number | null
          recommended_merge: number | null
          recommended_needs_review: number | null
          recommended_noindex: number | null
          recommended_reject: number | null
          reviewed: number | null
          total: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      person_missing_content_review_view: {
        Row: {
          activation_status: string | null
          ai_bio_status: string | null
          distinct_podcast_count: number | null
          editorial_priority: boolean | null
          episode_count: number | null
          guest_count: number | null
          has_ai_bio: boolean | null
          has_overview_text: boolean | null
          host_count: number | null
          is_browsable_in_people_hub: boolean | null
          is_indexable: boolean | null
          is_public: boolean | null
          manually_seeded: boolean | null
          mapped_podcasts: string[] | null
          mentioned_count: number | null
          missing_reason: string | null
          name: string | null
          person_id: string | null
          recommended_action: string | null
          sample_episode_titles: string[] | null
          slug: string | null
          strong_mention_count: number | null
          subject_count: number | null
          wikipedia_match_status: string | null
        }
        ComputedFields: never
        Insert: {
          activation_status?: string | null
          ai_bio_status?: string | null
          distinct_podcast_count?: number | null
          editorial_priority?: boolean | null
          episode_count?: number | null
          guest_count?: number | null
          has_ai_bio?: never
          has_overview_text?: never
          host_count?: number | null
          is_browsable_in_people_hub?: boolean | null
          is_indexable?: boolean | null
          is_public?: boolean | null
          manually_seeded?: boolean | null
          mapped_podcasts?: never
          mentioned_count?: number | null
          missing_reason?: never
          name?: string | null
          person_id?: string | null
          recommended_action?: never
          sample_episode_titles?: never
          slug?: string | null
          strong_mention_count?: number | null
          subject_count?: number | null
          wikipedia_match_status?: string | null
        }
        Update: {
          activation_status?: string | null
          ai_bio_status?: string | null
          distinct_podcast_count?: number | null
          editorial_priority?: boolean | null
          episode_count?: number | null
          guest_count?: number | null
          has_ai_bio?: never
          has_overview_text?: never
          host_count?: number | null
          is_browsable_in_people_hub?: boolean | null
          is_indexable?: boolean | null
          is_public?: boolean | null
          manually_seeded?: boolean | null
          mapped_podcasts?: never
          mentioned_count?: number | null
          missing_reason?: never
          name?: string | null
          person_id?: string | null
          recommended_action?: never
          sample_episode_titles?: never
          slug?: string | null
          strong_mention_count?: number | null
          subject_count?: number | null
          wikipedia_match_status?: string | null
        }
        Relationships: []
      }
      person_public_episode_links_v1: {
        Row: {
          confidence: number | null
          episode_id: string | null
          final_relevance_score: number | null
          mention_type: string | null
          page_role: string | null
          person_id: string | null
          podcast_id: string | null
          published_at: string | null
          relevance_status: string | null
          validation_source: string | null
          verified: boolean | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "person_episode_mentions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "episodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_data_quality_issues"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_episode_id_fkey"
            columns: ["episode_id"]
            isOneToOne: false
            referencedRelation: "v_episode_quality_indicator_audit"
            referencedColumns: ["episode_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_episode_mentions_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      person_show_host_roles_v1: {
        Row: {
          inherited_episodes: number | null
          owner_confirmed: boolean | null
          person_id: string | null
          podcast_id: string | null
          provenance: string | null
          role: string | null
          rule_ids: string[] | null
          source_quote: string | null
          source_url: string | null
          valid_from: string | null
          valid_until: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_canonical_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "person_host_rules_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      reddit_name_index: {
        Row: {
          entity_id: string | null
          kind: string | null
          name: string | null
          norm_name: string | null
          path: string | null
          rank_label: string | null
          weight: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      te_podiverzumod_shares_public: {
        Row: {
          aura_colors: string[] | null
          created_at: string | null
          expires_at: string | null
          result_description: string | null
          result_subtitle: string | null
          result_title: string | null
          result_type: string | null
          share_id: string | null
          tags: string[] | null
        }
        ComputedFields: never
        Insert: {
          aura_colors?: string[] | null
          created_at?: string | null
          expires_at?: string | null
          result_description?: string | null
          result_subtitle?: string | null
          result_title?: string | null
          result_type?: string | null
          share_id?: string | null
          tags?: string[] | null
        }
        Update: {
          aura_colors?: string[] | null
          created_at?: string | null
          expires_at?: string | null
          result_description?: string | null
          result_subtitle?: string | null
          result_title?: string | null
          result_type?: string | null
          share_id?: string | null
          tags?: string[] | null
        }
        Relationships: []
      }
      trendradar_milestone_channels_v1: {
        Row: {
          confirmed_video_rows: number | null
          last_video_published_at_utc: string | null
          next_due_at: string | null
          pending_checkpoints: number | null
          podcast_id: string | null
          podcast_title: string | null
          valid_measurements: number | null
          videos_published_30d: number | null
          youtube_channel_id: string | null
          youtube_channel_name: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      trendradar_milestone_eligible_v1: {
        Row: {
          episode_duration_seconds: number | null
          episode_id: string | null
          episode_title: string | null
          link_id: string | null
          podcast_id: string | null
          podcast_title: string | null
          published_at: string | null
          youtube_channel_id: string | null
          youtube_channel_title: string | null
          youtube_duration_seconds: number | null
          youtube_title: string | null
          youtube_video_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      trendradar_milestone_wide_v1: {
        Row: {
          d1_observed_at: string | null
          d1_status: string | null
          d1_views: number | null
          d120_observed_at: string | null
          d120_status: string | null
          d120_views: number | null
          d3_observed_at: string | null
          d3_status: string | null
          d3_views: number | null
          d30_observed_at: string | null
          d30_status: string | null
          d30_views: number | null
          d60_observed_at: string | null
          d60_status: string | null
          d60_views: number | null
          d7_observed_at: string | null
          d7_status: string | null
          d7_views: number | null
          d90_observed_at: string | null
          d90_status: string | null
          d90_views: number | null
          duration_seconds: number | null
          episode_duration_seconds: number | null
          episode_id: string | null
          episode_title: string | null
          milestones: Json | null
          podcast_id: string | null
          podcast_title: string | null
          published_at_utc: string | null
          video_title: string | null
          video_url: string | null
          youtube_channel_id: string | null
          youtube_channel_name: string | null
          youtube_video_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      trendradar_verified_video_episodes_v1: {
        Row: {
          duration_seconds: number | null
          episode_title: string | null
          podcast_id: string | null
          podcast_slug: string | null
          podcast_title: string | null
          published_at: string | null
          review_revision: number | null
          reviewed_at: string | null
          rule_id: string | null
          source_url: string | null
          verification_id: string | null
          youtube_channel_id: string | null
          youtube_video_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "trendradar_video_inventory_youtube_channel_id_fkey"
            columns: ["youtube_channel_id"]
            isOneToOne: false
            referencedRelation: "trendradar_channel_watch"
            referencedColumns: ["youtube_channel_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "trendradar_video_reviews_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "trendradar_series_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      v_canonical_topic_aliases: {
        Row: {
          alias: string | null
          canonical_name: string | null
          canonical_slug: string | null
          domain: string | null
          normalized_alias: string | null
          source: string | null
          topic_id: string | null
          updated_at: string | null
          weight: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_data_repair_queue: {
        Row: {
          action_order: number | null
          display_title: string | null
          episode_id: string | null
          issue_codes: string[] | null
          may_require_ai: boolean | null
          podcast_display_title: string | null
          podcast_id: string | null
          podcast_title: string | null
          podiverzum_rank: number | null
          priority_score: number | null
          published_at: string | null
          rank_label: string | null
          repair_action: string | null
          safety_policy: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_entity_quality_issues: {
        Row: {
          ai_review_score: number | null
          ai_review_status: string | null
          distinct_podcast_count: number | null
          entity_id: string | null
          entity_kind: string | null
          entity_type: string | null
          episode_count: number | null
          is_browsable_in_hub: boolean | null
          is_indexable: boolean | null
          is_public: boolean | null
          issue_codes: string[] | null
          may_require_ai: boolean | null
          mention_count: number | null
          name: string | null
          priority_score: number | null
          repair_action: string | null
          safety_policy: string | null
          slug: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_episode_data_quality_issues: {
        Row: {
          clean_length: number | null
          clean_source_hash: string | null
          clean_updated_at: string | null
          cleaner_method: string | null
          display_title: string | null
          embedding_updated_at: string | null
          entity_signal_count: number | null
          episode_id: string | null
          issue_codes: string[] | null
          issue_count: number | null
          podcast_display_title: string | null
          podcast_id: string | null
          podcast_title: string | null
          podiverzum_rank: number | null
          priority_score: number | null
          published_at: string | null
          rank_label: string | null
          raw_length: number | null
          retention_ratio: number | null
          title: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      v_episode_quality_indicator_audit: {
        Row: {
          audio_url: string | null
          computed_episode_score: number | null
          data_issue_codes: string[] | null
          data_issue_count: number | null
          display_title: string | null
          displayed_quality_score: number | null
          episode_id: string | null
          legacy_episode_rank: number | null
          legacy_episode_rank_label: string | null
          legacy_episode_rank_reason: Json | null
          legacy_episode_rank_updated_at: string | null
          podcast_display_title: string | null
          podcast_id: string | null
          podcast_title: string | null
          podiverzum_rank: number | null
          published_at: string | null
          quality_issue_codes: string[] | null
          quality_issue_count: number | null
          quality_priority_score: number | null
          rank_label: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_evergreen"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "mv_homepage_feed"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "podcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "trendradar_milestone_channels_v1"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_hu_archive_completeness"
            referencedColumns: ["podcast_id"]
          },
          {
            foreignKeyName: "episodes_podcast_id_fkey"
            columns: ["podcast_id"]
            isOneToOne: false
            referencedRelation: "v_youtube_native_transcript_candidates"
            referencedColumns: ["podcast_id"]
          },
        ]
      }
      v_hu_archive_completeness: {
        Row: {
          episode_count: number | null
          full_backfill_completed_at: string | null
          hydrated_episode_count: number | null
          last_fetched_at: string | null
          latest_episode_at: string | null
          oldest_episode_at: string | null
          pass_status: string | null
          pi_backfill_approved: boolean | null
          pi_backfill_completed_at: string | null
          pi_backfill_episode_count: number | null
          pi_gap: number | null
          podcast_id: string | null
          podiverzum_rank: number | null
          rank_label: string | null
          rss_status: string | null
          rss_url: string | null
          slug: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_person_collision_buckets: {
        Row: {
          any_ambiguous: boolean | null
          any_duplicate: boolean | null
          avg_risk: number | null
          existing_labels: string[] | null
          max_risk: number | null
          normalized_name: string | null
          person_ids: string[] | null
          row_count: number | null
          total_eps: number | null
          total_pods: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_person_diag_alias_review_queue: {
        Row: {
          alias: string | null
          confidence: number | null
          created_at: string | null
          id: string | null
          normalized_alias: string | null
          on_surname_watchlist: boolean | null
          person_id: string | null
          person_name: string | null
          person_slug: string | null
          review_reason: string | null
          reviewed_at: string | null
          scope: string | null
          source: string | null
          status: string | null
          token_count: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_activation_status_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_action_queue_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_ai_duplicate_candidates_view"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "person_missing_content_review_view"
            referencedColumns: ["person_id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_a_id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_duplicate_clusters"
            referencedColumns: ["person_b_id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_high_reject_ratio"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_pending_backlog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_surname_only_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "person_aliases_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "v_person_diag_weak_public_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      v_person_diag_duplicate_clusters: {
        Row: {
          a_eps: number | null
          a_indexable: boolean | null
          a_public: boolean | null
          b_eps: number | null
          b_indexable: boolean | null
          b_public: boolean | null
          person_a_id: string | null
          person_a_name: string | null
          person_a_slug: string | null
          person_b_id: string | null
          person_b_name: string | null
          person_b_slug: string | null
          sim: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_person_diag_high_reject_ratio: {
        Row: {
          accepted_cnt: number | null
          gated_episode_count: number | null
          id: string | null
          is_indexable: boolean | null
          is_public: boolean | null
          name: string | null
          needs_review_cnt: number | null
          pending_cnt: number | null
          reject_ratio: number | null
          rejected_cnt: number | null
          slug: string | null
          total_cnt: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_person_diag_pending_backlog: {
        Row: {
          id: string | null
          is_indexable: boolean | null
          is_public: boolean | null
          name: string | null
          needs_review_cnt: number | null
          pending_cnt: number | null
          slug: string | null
          total_mentions: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_person_diag_surname_only_candidates: {
        Row: {
          confidence: number | null
          gated_episode_count: number | null
          gated_podcast_count: number | null
          id: string | null
          identity_status: string | null
          is_browsable_in_people_hub: boolean | null
          is_indexable: boolean | null
          is_public: boolean | null
          name: string | null
          on_watchlist: boolean | null
          risk_level: string | null
          slug: string | null
          token_count: number | null
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          gated_episode_count?: number | null
          gated_podcast_count?: number | null
          id?: string | null
          identity_status?: string | null
          is_browsable_in_people_hub?: boolean | null
          is_indexable?: boolean | null
          is_public?: boolean | null
          name?: string | null
          on_watchlist?: never
          risk_level?: never
          slug?: string | null
          token_count?: never
        }
        Update: {
          confidence?: number | null
          gated_episode_count?: number | null
          gated_podcast_count?: number | null
          id?: string | null
          identity_status?: string | null
          is_browsable_in_people_hub?: boolean | null
          is_indexable?: boolean | null
          is_public?: boolean | null
          name?: string | null
          on_watchlist?: never
          risk_level?: never
          slug?: string | null
          token_count?: never
        }
        Relationships: []
      }
      v_person_diag_weak_public_pages: {
        Row: {
          accepted_cnt: number | null
          confidence: number | null
          gated_episode_count: number | null
          gated_podcast_count: number | null
          id: string | null
          is_browsable_in_people_hub: boolean | null
          is_indexable: boolean | null
          is_public: boolean | null
          name: string | null
          pending_cnt: number | null
          slug: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_youtube_native_transcript_candidates: {
        Row: {
          confirmed_youtube_episodes: number | null
          last_caption_check_at: string | null
          native_transcript_untried_episodes: number | null
          podcast_id: string | null
          podcast_title: string | null
          stored_transcript_episodes: number | null
          youtube_caption_available_episodes: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      ack_episode_source_changes_v1: {
        Args: { p_error?: string; p_items: Json; p_lease_token: string }
        Returns: Json
      }
      acquire_person_source_lane_v1: {
        Args: { _lane: string; _seconds: number }
        Returns: string
      }
      acquire_podcast_discovery_run_v1: {
        Args: { p_owner: string; p_seconds: number }
        Returns: boolean
      }
      acquire_youtube_scout_run_v1: {
        Args: { p_owner: string; p_seconds: number }
        Returns: boolean
      }
      activate_people_with_verified_episodes_v1: {
        Args: { _limit?: number }
        Returns: number
      }
      add_ai_spend: {
        Args: {
          p_amount: number
          p_calls?: number
          p_day: string
          p_kind: string
        }
        Returns: undefined
      }
      admin_person_missing_content: {
        Args: { p_limit?: number }
        Returns: {
          activation_status: string | null
          ai_bio_status: string | null
          distinct_podcast_count: number | null
          editorial_priority: boolean | null
          episode_count: number | null
          guest_count: number | null
          has_ai_bio: boolean | null
          has_overview_text: boolean | null
          host_count: number | null
          is_browsable_in_people_hub: boolean | null
          is_indexable: boolean | null
          is_public: boolean | null
          manually_seeded: boolean | null
          mapped_podcasts: string[] | null
          mentioned_count: number | null
          missing_reason: string | null
          name: string | null
          person_id: string | null
          recommended_action: string | null
          sample_episode_titles: string[] | null
          slug: string | null
          strong_mention_count: number | null
          subject_count: number | null
          wikipedia_match_status: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "person_missing_content_review_view"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admit_promo_editorial_review_v1: {
        Args: { p_ids: string[]; p_priority: number }
        Returns: Json
      }
      ai_call_audit_compact: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      ai_call_audit_drain_tick: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      ai_summary_replace_preserving_v1: {
        Args: {
          p_episode_id: string
          p_expected: string
          p_new: string
          p_used_hash: string
        }
        Returns: string
      }
      ai_summary_restore_reconcile_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      apply_audio_source_repair_v1: {
        Args: {
          p_action: string
          p_backoff_minutes?: number
          p_batch_id: string
          p_episode_id: string
          p_expected_audio_url: string
          p_match_evidence?: Json
          p_match_method?: string
          p_new_apple_url?: string
          p_new_audio_url?: string
          p_new_episode_url?: string
          p_new_spotify_url?: string
          p_new_youtube_url?: string
          p_probe_detail?: Json
          p_probe_status?: number
          p_probe_verdict?: string
          p_resolution_note?: string
        }
        Returns: Json
      }
      apply_award_topic_fixture_v1: {
        Args: { _action_keys: string[]; _dry_run?: boolean; _run_id: string }
        Returns: Json
      }
      apply_clean_text_repair_v1: {
        Args: { p_batch_id: string; p_items: Json }
        Returns: Json
      }
      apply_entity_description_draft_v1: {
        Args: { _draft: string }
        Returns: string
      }
      apply_episode_enrichment_chunk_v1: {
        Args: { p_items: Json; p_job: string; p_token: string }
        Returns: Json
      }
      apply_episode_enrichment_item_v1: {
        Args: {
          p_cost: number
          p_episode: string
          p_errors: Json
          p_fingerprint: string
          p_result: Json
          p_role_items: Json
        }
        Returns: Json
      }
      apply_episode_entities_v1: {
        Args: {
          p_episode_id: string
          p_fields: Json
          p_reason?: string
          p_result?: string
          p_used_hash: string
        }
        Returns: string
      }
      apply_episode_seo_result_v1: {
        Args: {
          p_episode_id: string
          p_fields: Json
          p_primary: string
          p_used_hash: string
        }
        Returns: string
      }
      apply_episode_summary_detail_repair_v1: {
        Args: {
          p_episode_id: string
          p_expected: string
          p_job_id: string
          p_new: string
          p_used_hash: string
        }
        Returns: string
      }
      apply_episode_summary_repair_v1: {
        Args: {
          p_episode_id: string
          p_expected: string
          p_job_id: string
          p_new: string
          p_used_hash: string
        }
        Returns: string
      }
      apply_episode_topics_v1: {
        Args: {
          p_episode_id: string
          p_rows: Json
          p_used_hash: string
          p_version: number
        }
        Returns: string
      }
      apply_existing_rss_backfill_batch_v1: {
        Args: {
          _batch_id: string
          _items: Json
          _run_id: string
          _token: string
        }
        Returns: Json
      }
      apply_existing_rss_quality_v1: {
        Args: { p_batch_id: string; p_items: Json }
        Returns: Json
      }
      apply_explicit_publisher_guest_labels_v1: {
        Args: { _dry_run?: boolean; _limit?: number; _token: string }
        Returns: Json
      }
      apply_legacy_editorial_review_base_v1: {
        Args: { p_episode: string }
        Returns: string
      }
      apply_legacy_editorial_review_v1: {
        Args: { p_episode: string }
        Returns: string
      }
      apply_org_quality_holds_v1: {
        Args: { _dry_run?: boolean; _limit?: number; _run_id?: string }
        Returns: Json
      }
      apply_person_episode_credit_rules_v1: {
        Args: { _limit?: number }
        Returns: Json
      }
      apply_person_host_identity_override_v1: {
        Args: {
          _dry_run?: boolean
          _limit?: number
          _rule_ids: string[]
          _token: string
        }
        Returns: Json
      }
      apply_person_host_rules_v1: { Args: { _limit?: number }; Returns: Json }
      apply_person_judge_pair: {
        Args: { _episode: string; _person: string; _token: string }
        Returns: Json
      }
      apply_person_nonperson_rules_v1: {
        Args: {
          _dry_run?: boolean
          _limit?: number
          _run: string
          _token: string
        }
        Returns: Json
      }
      apply_person_nonperson_rules_v2: {
        Args: {
          _dry_run?: boolean
          _limit?: number
          _run: string
          _token: string
        }
        Returns: Json
      }
      apply_person_openai_batch_item: { Args: { _item: string }; Returns: Json }
      apply_person_openai_escalation_item: {
        Args: { _item: string }
        Returns: Json
      }
      apply_person_production_credit_v1: {
        Args: { _items: Json }
        Returns: Json
      }
      apply_person_role_label_v1: { Args: { _items: Json }; Returns: Json }
      apply_podcast_canonical_mapping_v1: {
        Args: {
          p_alias_podcast_id: string
          p_allow_audio_fallback?: boolean
          p_canonical_podcast_id: string
          p_evidence?: Json
          p_group_key: string
        }
        Returns: Json
      }
      apply_podcast_lossless_merge_v1: {
        Args: {
          p_alias_podcast_id: string
          p_allow_audio_fallback?: boolean
          p_canonical_podcast_id: string
          p_evidence?: Json
          p_group_key: string
        }
        Returns: Json
      }
      apply_promo_editorial_review_v1: {
        Args: { p_episode: string }
        Returns: string
      }
      apply_topic_cluster_staging: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      apply_wiki_safe_match_v1: {
        Args: {
          _candidate: Json
          _id: string
          _kind: string
          _patch: Json
          _policy: string
          _reason: string
          _run_id: string
        }
        Returns: string
      }
      apply_youtube_channel_evidence_v1: {
        Args: {
          p_candidates: Json
          p_evidence: Json
          p_lane: string
          p_mark_scouted?: boolean
          p_podcast_id: string
          p_winner_channel_id: string
        }
        Returns: Json
      }
      autoprewarm_dump_now: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      autoprewarm_start_worker: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      award_csernus_identity_apply_v1: {
        Args: { _apply?: boolean }
        Returns: Json
      }
      award_csernus_identity_hash_v1: { Args: { v: Json }; Returns: string }
      award_csernus_identity_link_projection_v1: {
        Args: { v: Json }
        Returns: Json
      }
      award_csernus_identity_lock_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      award_csernus_identity_rekey_v1: {
        Args: { k: string; v: Json }
        Returns: Json
      }
      award_csernus_identity_semantic_v1: { Args: { v: Json }; Returns: Json }
      award_csernus_identity_state_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      award_org_identity_hold_v2: {
        Args: { _dry_run?: boolean; _run_id: string }
        Returns: Json
      }
      award_org_identity_undo_v2: {
        Args: { _dry_run?: boolean; _run_id: string }
        Returns: Json
      }
      award_org_type_hold_v1: {
        Args: { _dry_run?: boolean; _run_id: string }
        Returns: Json
      }
      award_org_type_undo_v1: {
        Args: { _dry_run?: boolean; _run_id: string }
        Returns: Json
      }
      award_reviewed_guest_json_hash_v1: { Args: { v: Json }; Returns: string }
      award_reviewed_guest_manifest_v1: {
        Args: Record<PropertyKey, never>
        Returns: {
          anchor_disposition_hash: string
          anchor_id: string
          anchor_mention_hash: string
          anchor_source_hash: string
          disposition_hash: string
          episode_id: string
          identity_hash: string
          mention_hash: string
          person_id: string
          proof: Json
          source_hash: string
        }[]
      }
      award_reviewed_guest_pair_state_v1: {
        Args: { _episode: string; _person: string }
        Returns: Json
      }
      award_reviewed_guest_pair_v1: {
        Args: { _apply?: boolean; _episode: string }
        Returns: Json
      }
      award_reviewed_guest_refresh_counts_v1: {
        Args: { _person: string }
        Returns: undefined
      }
      award_topic_fixture_manifest_v1: {
        Args: Record<PropertyKey, never>
        Returns: {
          action_key: string
          episode_id: string
          map_hash: string
          new_tag: string
          official_url: string
          old_tag: string
          reason_code: string
          source_hash: string
          topic_hash: string
          topic_id: string
        }[]
      }
      award_topic_fixture_preflight_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      award_topic_fixture_status_v1: {
        Args: { _action_key: string }
        Returns: string
      }
      backfill_mentions_from_people_array: {
        Args: { p_dry_run?: boolean; p_person_ids?: string[] }
        Returns: {
          inserted_count: number
          person_count: number
          sample: Json
        }[]
      }
      best_source_spotify_targets_v1: {
        Args: { p_after?: string; p_limit?: number }
        Returns: {
          episode_id: string
        }[]
      }
      best_source_youtube_gain_targets_v1: {
        Args: { p_after?: string; p_limit?: number }
        Returns: {
          episode_id: string
        }[]
      }
      cache_person_judge_batch: {
        Args: {
          _batch_id: string
          _cost: number
          _decisions: Json
          _model: string
          _source_hash: string
          _token: string
        }
        Returns: undefined
      }
      canonical_alias_backfill_apply: {
        Args: { p_dry?: boolean; p_kinds?: string[] }
        Returns: {
          collisions: number
          entity_kind: string
          noop: number
          renamed: number
        }[]
      }
      canonical_alias_backfill_dryrun: {
        Args: { p_kinds?: string[] }
        Returns: {
          entity_kind: string
          sample: Json
          total_rows: number
          would_collide: number
          would_rename: number
        }[]
      }
      category_episodes: {
        Args: { _limit?: number; _slug: string }
        Returns: {
          ai_summary: string
          audio_url: string
          companies: string[]
          display_title: string
          id: string
          image_url: string
          mentioned: string[]
          people: string[]
          podcast_category: string
          podcast_display_title: string
          podcast_featured: boolean
          podcast_id: string
          podcast_image_url: string
          podcast_rank: number
          podcast_rank_label: string
          podcast_rss_status: string
          podcast_slug: string
          podcast_title: string
          published_at: string
          slug: string
          source: string
          tickers: string[]
          title: string
          topics: string[]
        }[]
      }
      claim_ai_jobs: {
        Args: { _limit?: number; _lock_seconds?: number }
        Returns: {
          attempts: number
          completed_at: string | null
          cost_usd: number | null
          created_at: string
          id: string
          input_hash: string
          input_tokens: number | null
          kind: string
          last_error: string | null
          locked_until: string | null
          model: string | null
          output_tokens: number | null
          priority: number
          result: Json | null
          started_at: string | null
          status: string
          target_id: string
          target_type: string
        }[]
        SetofOptions: {
          from: "*"
          to: "ai_enrichment_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_ai_jobs_by_kind: {
        Args: { _kind: string; _limit: number; _lock_seconds?: number }
        Returns: {
          attempts: number
          completed_at: string | null
          cost_usd: number | null
          created_at: string
          id: string
          input_hash: string
          input_tokens: number | null
          kind: string
          last_error: string | null
          locked_until: string | null
          model: string | null
          output_tokens: number | null
          priority: number
          result: Json | null
          started_at: string | null
          status: string
          target_id: string
          target_type: string
        }[]
        SetofOptions: {
          from: "*"
          to: "ai_enrichment_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_audio_source_repair_queue_v1: {
        Args: { p_lease_seconds?: number; p_limit?: number; p_owner?: string }
        Returns: {
          apple_url: string
          attempts: number
          audio_health_status: string
          audio_manual_override: string
          audio_url: string
          best_spotify_meta_confidence: number
          best_spotify_meta_url: string
          confirmed_youtube_video_id: string
          episode_duration_seconds: number
          episode_guid: string
          episode_id: string
          episode_published_at: string
          episode_title: string
          episode_url: string
          error_event_count: number
          error_session_count: number
          last_error_at: string
          podcast_id: string
          podcast_rss_url: string
          podcast_title: string
          podcast_website_url: string
          recent_play_start_count: number
          recent_progress_after_last_error: number
          recent_progress_count: number
          spotify_url: string
          trigger_source: string
          youtube_url: string
        }[]
      }
      claim_audio_source_repair_queue_v2: {
        Args: { p_lease_seconds?: number; p_limit?: number; p_owner?: string }
        Returns: {
          apple_url: string
          attempts: number
          audio_health_status: string
          audio_manual_override: string
          audio_url: string
          best_spotify_meta_confidence: number
          best_spotify_meta_url: string
          confirmed_youtube_video_id: string
          episode_duration_seconds: number
          episode_guid: string
          episode_id: string
          episode_published_at: string
          episode_title: string
          episode_url: string
          error_event_count: number
          error_session_count: number
          last_error_at: string
          podcast_id: string
          podcast_rss_url: string
          podcast_title: string
          podcast_website_url: string
          previous_status: string
          priority: number
          recent_play_start_count: number
          recent_progress_after_last_error: number
          recent_progress_count: number
          requires_rss_match: boolean
          spotify_url: string
          trigger_source: string
          youtube_url: string
        }[]
      }
      claim_clean_text_repair_queue_ids_v1: {
        Args: { p_ids: string[]; p_lease_seconds?: number; p_owner: string }
        Returns: {
          attempts: number
          episode_id: string
          repair_kind: string
          source_fingerprint: string
        }[]
      }
      claim_clean_text_repair_queue_v1: {
        Args: { p_lease_seconds?: number; p_limit?: number; p_owner: string }
        Returns: {
          attempts: number
          episode_id: string
          repair_kind: string
          source_fingerprint: string
        }[]
      }
      claim_clean_text_repair_queue_v2: {
        Args: {
          p_lane?: string
          p_lease_seconds?: number
          p_limit?: number
          p_owner: string
        }
        Returns: {
          attempts: number
          episode_id: string
          repair_kind: string
          source_fingerprint: string
        }[]
      }
      claim_episode_enrichment_job_v1: {
        Args: { p_limit?: number }
        Returns: Json
      }
      claim_episode_source_changes_v1: {
        Args: { p_lease_seconds?: number; p_limit?: number }
        Returns: {
          attempts: number
          change_seq: number
          enqueued_at: string
          episode_id: string
          first_enqueued_at: string
          lease_token: string
          priority: number
          reason: string
        }[]
      }
      claim_existing_rss_backfill_batch_v1: {
        Args: { _run_id: string; _token: string }
        Returns: Json
      }
      claim_legacy_editorial_review_job_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      claim_person_judge_batch: { Args: { _limit: number }; Returns: string[] }
      claim_person_judge_pairs: {
        Args: { _limit: number; _person_ids?: string[]; _token: string }
        Returns: Json[]
      }
      claim_person_openai_batch_pairs: {
        Args: {
          _job: string
          _limit: number
          _person_ids?: string[]
          _role?: string
        }
        Returns: Json[]
      }
      claim_person_openai_escalation_pairs: {
        Args: { _job: string; _limit: number }
        Returns: Json[]
      }
      claim_promo_editorial_review_job_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      claim_search_quality_items_v1: {
        Args: { p_lease_seconds?: number; p_limit: number; p_run_id: string }
        Returns: {
          attempts: number
          calibrate: boolean
          calibration: Json | null
          cost_usd: number
          created_at: string
          diagnostics: Json | null
          error: string | null
          id: string
          judgments: Json | null
          kind: string
          latency_ms: number | null
          lease_until: string | null
          metrics: Json | null
          query: string
          query_type: string | null
          results: Json | null
          run_id: string
          seed_episode_id: string | null
          source: string
          split: string
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "search_quality_items"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_youtube_candidate_recheck_podcasts: {
        Args: { p_lease_minutes?: number; p_limit: number }
        Returns: {
          attempts: number
          candidates: Json
          id: string
          rss_url: string
          spotify_publisher: string
          title: string
          website_url: string
        }[]
      }
      claim_youtube_episode_pair_podcasts: {
        Args: {
          p_claim_timeout_minutes?: number
          p_cutoff: string
          p_limit: number
          p_tiers: string[]
        }
        Returns: {
          id: string
          language_decision: string
          shadow_rank_tier: string
          title: string
          youtube_channel_id: string
        }[]
      }
      claim_youtube_first_party_podcasts: {
        Args: {
          p_lease_minutes?: number
          p_limit: number
          p_skip_open_candidates?: boolean
        }
        Returns: {
          attempts: number
          id: string
          rss_url: string
          spotify_publisher: string
          title: string
          website_url: string
        }[]
      }
      classify_ai_referral_v1: {
        Args: { p_referrer: string; p_utm_source: string }
        Returns: string
      }
      classify_person_pair_dispositions_v1: {
        Args: { _after_episode: string; _after_person: string; _limit: number }
        Returns: Json
      }
      clean_slug: { Args: { fallback: string; input: string }; Returns: string }
      clean_text_content_hash: { Args: { p_text: string }; Returns: string }
      clean_text_quality_audit_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      clean_text_repair_fingerprint_v1: {
        Args: { p_description: string }
        Returns: string
      }
      clean_text_repair_queue_legacy_inputs_v1: {
        Args: { p_episode_ids: string[] }
        Returns: Json
      }
      clean_text_repair_queue_seed_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      clean_text_repair_queue_status_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      clean_text_repair_queue_targets_v1: {
        Args: { p_episode_ids: string[] }
        Returns: {
          active_backups: number
          best_source_type: string
          clean_text_status: string
          current_cleaned_text: string
          current_cleaner_method: string
          current_source_hash: string
          description: string
          episode_id: string
          has_clean_row: boolean
          is_hungarian: boolean
          same_description_in_show: number
          source_fingerprint: string
          summary: string
        }[]
      }
      clean_text_repair_targets_v1: {
        Args: { p_kind: string; p_limit?: number }
        Returns: {
          best_evidence: Json
          best_raw_text: string
          best_source_type: string
          clean_text_status: string
          current_cleaned_text: string
          current_cleaner_method: string
          current_source_hash: string
          description: string
          episode_id: string
          summary: string
        }[]
      }
      clean_text_repair_targets_v2: {
        Args: {
          p_episode_ids?: string[]
          p_kind: string
          p_limit?: number
          p_offset?: number
        }
        Returns: {
          active_backups: number
          best_source_type: string
          clean_text_status: string
          current_cleaned_text: string
          current_cleaner_method: string
          current_source_hash: string
          description: string
          episode_id: string
          has_clean_row: boolean
          same_description_in_show: number
          summary: string
        }[]
      }
      complete_clean_text_repair_queue_v1: {
        Args: { p_owner: string; p_results: Json }
        Returns: Json
      }
      complete_unknown_tokens_v1: {
        Args: { p_tokens: string[] }
        Returns: {
          kind: string
          similarity: number
          suggestion: string
          token: string
        }[]
      }
      control_existing_rss_backfill_v1: {
        Args: { _action: string; _confirm: string; _run_id: string }
        Returns: Json
      }
      count_pipeline_pending: { Args: { kind: string }; Returns: number }
      cron_revert_title_cleanup: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      dedup_episodes_audio_url_batch: {
        Args: { _batch?: number }
        Returns: number
      }
      dedup_episodes_guid_batch: { Args: { _batch?: number }; Returns: number }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      delete_my_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      demote_publisher_self_orgs: {
        Args: Record<PropertyKey, never>
        Returns: {
          demoted_count: number
        }[]
      }
      derivation_apply_outcome_v1: {
        Args: {
          p_action: string
          p_episode_id: string
          p_live: string
          p_reason: string
          p_result: string
          p_stage: string
          p_usable: boolean
          p_used_hash: string
        }
        Returns: string
      }
      derivation_dispatch_eligible_count_v1: {
        Args: { p_cap?: number }
        Returns: number
      }
      derivation_health_item_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      derivation_lock_decide_v1: {
        Args: { p_episode_id: string; p_stage: string; p_used_hash: string }
        Returns: {
          action: string
          clean_usable: boolean
          has_state: boolean
          live_hash: string
          stage_status: string
        }[]
      }
      derivation_stage_after_change: {
        Args: {
          p_has_output: boolean
          p_new_hash: string
          p_prev_hash: string
          p_prev_status: string
          p_usable: boolean
        }
        Returns: string
      }
      dispatch_stale_derivations_v1: {
        Args: { p_dry_run?: boolean; p_limit?: number }
        Returns: {
          clean_hash: string
          entity_action: string
          episode_id: string
          podcast_id: string
          seo_dispatch: boolean
          topic_action: string
        }[]
      }
      email_queue_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      embed_candidate_stats: {
        Args: { _model: string; _tiers: string[] }
        Returns: Json
      }
      embed_chunks_candidate_stats: { Args: { _model: string }; Returns: Json }
      embed_episode_candidate_stats: { Args: { _model: string }; Returns: Json }
      end_pipeline_catchup_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      enqueue_ai_summary_detail_repair_v1: {
        Args: { p_days?: number; p_limit?: number }
        Returns: number
      }
      enqueue_ai_summary_repair_v1: {
        Args: { p_limit?: number }
        Returns: number
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      enqueue_targeted_double_encoded_archive_v1: {
        Args: { p_limit?: number; p_podcast_slug: string }
        Returns: Json
      }
      entity_description_sources_v1: {
        Args: { _kind: string; _limit: number }
        Returns: Json
      }
      episode_cards_backfill_tick: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      episode_classifier_stats: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      episode_editorial_author_locked_v1: {
        Args: { p_evidence: Json; p_guid: string; p_title: string }
        Returns: boolean
      }
      episode_enrichment_allowed_v1: {
        Args: { p_require_enabled?: boolean }
        Returns: boolean
      }
      episode_enrichment_content_quote_v1: {
        Args: { p_quote: string }
        Returns: boolean
      }
      episode_enrichment_input_v1: {
        Args: { p_episode: string }
        Returns: Json
      }
      episode_enrichment_pilot_counts_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      episode_enrichment_progress_v1: {
        Args: { p_detail?: string; p_event: string }
        Returns: Json
      }
      episode_ingest_excluded_v1: { Args: { p_item: Json }; Returns: boolean }
      episode_topic_slug_backfill_tick: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      etsm_published_backfill: { Args: { _batch?: number }; Returns: number }
      existing_rss_backfill_background_allowed_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      existing_rss_backfill_candidate_v1: {
        Args: {
          c: Omit<
            Database["public"]["Tables"]["episode_clean_text"]["Row"],
            Database["public"]["Tables"]["episode_clean_text"]["ComputedFields"]
          >
          e: Omit<
            Database["public"]["Tables"]["episodes"]["Row"],
            Database["public"]["Tables"]["episodes"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      existing_rss_quality_inputs_v1: {
        Args: { p_ids: string[] }
        Returns: {
          ai_summary_source: string
          cleaned_text: string
          cleaner_method: string
          episode_id: string
          protected: boolean
          quality_reasons: string[]
          quality_status: string
          quality_version: string
          raw: string
          same_description_count: number
          source_hash: string
          source_type: string
        }[]
      }
      extend_pipeline_catchup_v1: {
        Args: {
          p_cron?: Json
          p_dispatch_tuning?: Json
          p_reason?: string
          p_runner_cadence?: Json
          p_settings?: Json
        }
        Returns: Json
      }
      external_ai_budget_charge_v1: {
        Args: { _amount: number; _lane: string; _ref: string }
        Returns: Json
      }
      fail_seo_job_terminal_v1: {
        Args: {
          p_job_id: string
          p_last_error: string
          p_mark?: Json
          p_result?: Json
        }
        Returns: Json
      }
      feed_url_key_v1: { Args: { p_url: string }; Returns: string }
      find_existing_podcast: {
        Args: { p_rss_url: string; p_title: string }
        Returns: string
      }
      finish_episode_enrichment_job_v1: {
        Args: { p_batch_status: string; p_job: string; p_token: string }
        Returns: Json
      }
      finish_existing_rss_backfill_batch_v1: {
        Args: {
          _batch_id: string
          _outcomes: Json
          _run_id: string
          _token: string
        }
        Returns: Json
      }
      formula_c_candidates: {
        Args: { _limit?: number }
        Returns: {
          id: string
        }[]
      }
      formula_c_status: { Args: Record<PropertyKey, never>; Returns: Json }
      fresh_episode_coverage_v1: {
        Args: { _from_days?: number; _to_days?: number }
        Returns: Json
      }
      get_active_taste_cards: {
        Args: { p_limit?: number }
        Returns: {
          archetype_tags: string[]
          card_embedding: string
          catalog_fit_score: number
          format_tags: string[]
          id: string
          image_url: string
          mood_tags: string[]
          priority: number
          psych_tags: string[]
          sensitivity_level: string
          stage: string
          subtitle: string
          title: string
          top_episode_similarity: number
          topic_tags: string[]
        }[]
      }
      get_ai_referral_stats_v1: { Args: { p_days?: number }; Returns: Json }
      get_checked_prerender_v1: {
        Args: { p_cutoff: string; p_episode_slug: string; p_show_slug: string }
        Returns: Json
      }
      get_cron_health: { Args: Record<PropertyKey, never>; Returns: Json }
      get_data_quality_snapshot_v1: {
        Args: { _recent_days?: number; _sample_limit?: number }
        Returns: Json
      }
      get_data_repair_plan_v1: {
        Args: { _include_ai?: boolean; _limit?: number; _recent_days?: number }
        Returns: Json
      }
      get_entity_quality_snapshot_v1: {
        Args: { _limit?: number }
        Returns: Json
      }
      get_episode_derivation_inputs_v1: {
        Args: { p_ids: string[] }
        Returns: {
          clean_hash: string
          cleaned_text: string
          cleaner_method: string
          episode_id: string
          quality_status: string
        }[]
      }
      get_episode_enrichment_public_v1: {
        Args: { p_episode: string }
        Returns: Json
      }
      get_episode_index_text: {
        Args: { p_episode_id: string; p_max_chars?: number }
        Returns: string
      }
      get_episode_person_links_v1: {
        Args: { p_episode_id: string }
        Returns: {
          person_id: string
          verified: boolean
        }[]
      }
      get_episode_public_clean_description_v1: {
        Args: { p_episode_id: string }
        Returns: string
      }
      get_episode_public_clean_description_v2: {
        Args: { p_episode_id: string }
        Returns: Json
      }
      get_homepage_rails_v1: {
        Args: {
          _category_limit?: number
          _evergreen_limit?: number
          _max_categories?: number
          _trending_limit?: number
        }
        Returns: Json
      }
      get_homepage_rails_with_images_v1: {
        Args: {
          _category_limit?: number
          _evergreen_limit?: number
          _max_categories?: number
          _trending_limit?: number
        }
        Returns: Json
      }
      get_linkable_entities: {
        Args: { p_organizations?: string[]; p_people?: string[] }
        Returns: {
          kind: string
          slug: string
        }[]
      }
      get_linkable_episode_people_v1: {
        Args: { p_episode_ids: string[] }
        Returns: {
          episode_id: string
          slug: string
        }[]
      }
      get_mood_episode_recommendations: {
        Args: { p_exclude?: string[]; p_limit?: number; p_mood_slug: string }
        Returns: {
          ai_summary: string
          audio_url: string
          description: string
          display_title: string
          episode_id: string
          final_score: number
          image_url: string
          podcast_category: string
          podcast_display_title: string
          podcast_id: string
          podcast_image_url: string
          podcast_slug: string
          podcast_title: string
          podiverzum_rank: number
          published_at: string
          rank_label: string
          similarity: number
          slug: string
          summary: string
          title: string
          topics: string[]
        }[]
      }
      get_ops_dashboard_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_person_identity_status_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_person_page_episodes_v1: {
        Args: { p_limit?: number; p_person_id: string }
        Returns: {
          ai_summary: string
          audio_url: string
          companies: string[]
          confidence: number
          display_title: string
          final_relevance_score: number
          id: string
          image_url: string
          latest_episode_at: string
          mention_type: string
          mentioned: string[]
          people: string[]
          podcast_category: string
          podcast_display_title: string
          podcast_featured: boolean
          podcast_id: string
          podcast_image_url: string
          podcast_rank: number
          podcast_rank_label: string
          podcast_rss_status: string
          podcast_slug: string
          podcast_title: string
          published_at: string
          relevance_status: string
          role_type: string
          slug: string
          tickers: string[]
          title: string
          topics: string[]
          total_episodes: number
          total_podcasts: number
          verified: boolean
        }[]
      }
      get_person_review_status_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_person_rule_lanes_status_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_personalized_mood_cards: {
        Args: { p_dow?: number; p_hour?: number; p_viewport?: string }
        Returns: {
          description: string
          energy_level: string
          href: string
          reason_label: string
          representative_episode_count: number
          short_description: string
          slug: string
          sort_order: number
          title: string
        }[]
      }
      get_pipeline_health_snapshot_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_pipeline_runner_health_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_podcast_archive_years_pilot_v1: {
        Args: { p_podcast_id: string }
        Returns: {
          episode_count: number
          latest_published_at: string
          year: number
        }[]
      }
      get_podcast_archive_years_v1: {
        Args: { p_min_episodes?: number; p_podcast_id: string }
        Returns: {
          episode_count: number
          latest_published_at: string
          year: number
        }[]
      }
      get_podcast_embedding_inputs_v2: {
        Args: { _ids: string[] }
        Returns: {
          card_topics: string[]
          category: string
          description: string
          id: string
          map_topics: string[]
          recent_titles: string[]
          title: string
        }[]
      }
      get_podcast_year_archive_page_v1: {
        Args: {
          p_page?: number
          p_page_size?: number
          p_podcast_slug: string
          p_year: number
        }
        Returns: Json
      }
      get_related_episodes_by_embedding: {
        Args: {
          p_downweight_same_podcast?: boolean
          p_episode_id: string
          p_limit?: number
        }
        Returns: {
          ai_summary: string
          audio_url: string
          description: string
          display_title: string
          episode_id: string
          final_score: number
          image_url: string
          podcast_category: string
          podcast_display_title: string
          podcast_id: string
          podcast_image_url: string
          podcast_slug: string
          podcast_title: string
          podiverzum_rank: number
          published_at: string
          rank_label: string
          related_reason: string
          similarity: number
          slug: string
          summary: string
          title: string
          topics: string[]
        }[]
      }
      get_shared_verified_people_v1: {
        Args: {
          p_candidate_ids?: string[]
          p_episode_id: string
          p_limit?: number
        }
        Returns: {
          episode_id: string
          person_id: string
          person_name: string
          person_slug: string
        }[]
      }
      get_similar_podcasts_by_embedding: {
        Args: { p_limit?: number; p_podcast_id: string }
        Returns: {
          apple_url: string
          category: string
          description: string
          display_title: string
          episode_count: number
          featured: boolean
          final_score: number
          id: string
          image_url: string
          latest_episode_at: string
          podiverzum_rank: number
          rank_label: string
          rss_status: string
          similarity: number
          slug: string
          spotify_url: string
          summary: string
          title: string
          website_url: string
          youtube_url: string
        }[]
      }
      get_swipe_seed_episodes: {
        Args: { p_limit?: number }
        Returns: {
          ai_summary: string
          display_title: string
          episode_id: string
          image_url: string
          podcast_id: string
          podcast_image_url: string
          podcast_slug: string
          podcast_title: string
          slug: string
          title: string
        }[]
      }
      get_swipe_seed_from_anchors:
        | {
            Args: {
              p_keywords?: string[]
              p_limit?: number
              p_person_ids?: string[]
              p_podcast_ids?: string[]
            }
            Returns: {
              ai_summary: string
              anchor_kind: string
              display_title: string
              episode_id: string
              image_url: string
              podcast_id: string
              podcast_image_url: string
              podcast_slug: string
              podcast_title: string
              slug: string
              title: string
            }[]
          }
        | {
            Args: {
              p_limit?: number
              p_person_ids?: string[]
              p_podcast_ids?: string[]
            }
            Returns: {
              ai_summary: string
              anchor_kind: string
              display_title: string
              episode_id: string
              image_url: string
              podcast_id: string
              podcast_image_url: string
              podcast_slug: string
              podcast_title: string
              slug: string
              title: string
            }[]
          }
      get_traffic_quality_v1: { Args: { p_days?: number }; Returns: Json }
      get_trending_podcasts: {
        Args: { p_limit?: number }
        Returns: {
          apple_url: string
          category: string
          description: string
          display_title: string
          id: string
          image_url: string
          podiverzum_rank: number
          rank_label: string
          slug: string
          snapshot_at: string
          sources: Json
          spotify_url: string
          summary: string
          title: string
          trending_score: number
          website_url: string
          youtube_url: string
        }[]
      }
      get_youtube_native_transcript_candidate_summary_v1: {
        Args: { limit_count?: number }
        Returns: {
          caption_coverage: number
          confirmed_youtube_episodes: number
          last_caption_check_at: string
          native_transcript_untried_episodes: number
          podcast_id: string
          podcast_title: string
          stored_transcript_episodes: number
          youtube_caption_available_episodes: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hu_chart_freshness: {
        Args: Record<PropertyKey, never>
        Returns: {
          days_old: number
          latest_snapshot: string
          rows_in_latest: number
          source: string
          stale: boolean
        }[]
      }
      hu_content_intelligence_v2: {
        Args: { _ids: string[] }
        Returns: {
          audio_coverage: number
          avg_description_len: number
          entity_coverage: number
          episode_count: number
          podcast_id: string
          recent_episode_count: number
          summary_coverage: number
          topic_coverage: number
        }[]
      }
      hu_market_popularity: {
        Args: Record<PropertyKey, never>
        Returns: {
          podcast_id: string
          rrf_score: number
          source_count: number
          sources: Json
        }[]
      }
      hu_norm_label: { Args: { v: string }; Returns: string }
      hu_recent_activity: {
        Args: { _ids: string[] }
        Returns: {
          avg_ep_title_len: number
          eps_180d: number
          eps_90d: number
          last_ep_at: string
          podcast_id: string
        }[]
      }
      immutable_unaccent: { Args: { s: string }; Returns: string }
      index_publisher_transcript_exact_v1: {
        Args: { p_episode_ids: string[] }
        Returns: Json
      }
      index_transcript_lexical_v1: {
        Args: {
          p_allowed_classes?: string[]
          p_chunk_chars?: number
          p_episode_ids: string[]
          p_overlap?: number
        }
        Returns: Json
      }
      is_hungarianish_public_ai_text: {
        Args: { _text: string }
        Returns: boolean
      }
      is_publicly_visible_hu_podcast: {
        Args: { p_id: string }
        Returns: boolean
      }
      js_normalize_ws_v1: { Args: { p: string }; Returns: string }
      legacy_editorial_extension_allowed_v1: {
        Args: { p_apply?: boolean; p_kind: string }
        Returns: boolean
      }
      legacy_editorial_prior_restore_proof_v1: {
        Args: { p_episode: string }
        Returns: Json
      }
      legacy_editorial_review_allowed_initial_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      legacy_editorial_review_allowed_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      legacy_editorial_review_input_base_v1: {
        Args: { p_episode: string }
        Returns: Json
      }
      legacy_editorial_review_input_extended_v1: {
        Args: { p_after_edit?: boolean; p_episode: string }
        Returns: Json
      }
      legacy_editorial_review_input_v1: {
        Args: { p_episode: string }
        Returns: Json
      }
      legacy_editorial_review_may_submit_v1: {
        Args: { p_job: string; p_token: string }
        Returns: boolean
      }
      legacy_editorial_write_fields_preserving_state_v1: {
        Args: {
          p_clean_hash: string
          p_episode: string
          p_expected: Json
          p_new: Json
        }
        Returns: Json
      }
      lexical_phrase_tsquery_v1: {
        Args: { p_prefix_last?: boolean; p_text: string }
        Returns: unknown
      }
      list_people_alpha: {
        Args: { p_letter?: string; p_limit?: number; p_offset?: number }
        Returns: {
          ai_bio: string
          ai_bio_confidence: number
          ai_bio_status: string
          disambiguation_label: string
          episode_count: number
          gated_episode_count: number
          gated_podcast_count: number
          guest_count: number
          host_count: number
          id: string
          identity_ambiguous: boolean
          image_url: string
          latest_accepted_relevant_episode_at: string
          manual_approved: boolean
          name: string
          podcast_count: number
          short_bio: string
          slug: string
          strong_mention_count: number
          total_count: number
          wikipedia_match_confidence: number
          wikipedia_match_status: string
        }[]
      }
      list_people_hub: {
        Args: { p_limit?: number; p_offset?: number; p_search?: string }
        Returns: {
          ai_bio: string
          ai_bio_confidence: number
          ai_bio_status: string
          disambiguation_label: string
          distinct_podcast_count: number
          episode_count: number
          gated_episode_count: number
          gated_podcast_count: number
          guest_count: number
          host_count: number
          id: string
          identity_ambiguous: boolean
          image_url: string
          latest_accepted_relevant_episode_at: string
          manual_approved: boolean
          name: string
          people_hub_score: number
          podcast_count: number
          recent_relevant_episode_count_30d: number
          short_bio: string
          slug: string
          strong_mention_count: number
          total_count: number
          wikipedia_match_confidence: number
          wikipedia_match_status: string
        }[]
      }
      list_sitemap_podcast_annual_archives_json_v1: {
        Args: { p_min_episodes?: number; p_page_size?: number }
        Returns: Json
      }
      list_sitemap_podcast_annual_archives_v1: {
        Args: { p_min_episodes?: number; p_page_size?: number }
        Returns: {
          episode_count: number
          lastmod: string
          podcast_slug: string
          rank_label: string
          total_pages: number
          year: number
        }[]
      }
      lock_legacy_editorial_extension_v1: {
        Args: { p_episode: string }
        Returns: boolean
      }
      mark_episode_derivation_v1: {
        Args: { p_items: Json; p_stage: string }
        Returns: Json
      }
      match_episodes_by_centroid: {
        Args: { p_disliked?: string[]; p_liked: string[]; p_limit?: number }
        Returns: {
          ai_summary: string
          display_title: string
          episode_id: string
          image_url: string
          podcast_id: string
          podcast_image_url: string
          podcast_slug: string
          podcast_title: string
          similarity: number
          slug: string
          title: string
        }[]
      }
      match_episodes_by_taste_vector: {
        Args: {
          p_exclude_episode_ids?: string[]
          p_limit?: number
          p_negative_vector?: string
          p_user_vector: string
        }
        Returns: {
          ai_summary: string
          category: string
          display_title: string
          episode_id: string
          final_score: number
          image_url: string
          podcast_id: string
          podcast_image_url: string
          podcast_slug: string
          podcast_title: string
          published_at: string
          similarity: number
          slug: string
          title: string
          topics: string[]
        }[]
      }
      match_episodes_by_user_history: {
        Args: { p_limit?: number; p_user_id: string }
        Returns: {
          ai_summary: string
          display_title: string
          episode_id: string
          image_url: string
          podcast_id: string
          podcast_image_url: string
          podcast_slug: string
          podcast_title: string
          similarity: number
          slug: string
          title: string
        }[]
      }
      match_hu_episodes_by_embedding: {
        Args: {
          match_count?: number
          min_similarity?: number
          query_embedding: string
        }
        Returns: {
          episode_id: string
          podcast_id: string
          similarity: number
        }[]
      }
      match_org_by_name: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          gated_episode_count: number
          id: string
          name: string
          org_type: string
          slug: string
          wikipedia_match_status: string
        }[]
      }
      match_person_host_rule_v1: {
        Args: { _episode: string; _person: string }
        Returns: string
      }
      match_podcast_by_name: {
        Args: { p_max?: number; p_q: string; p_threshold?: number }
        Returns: {
          match_type: string
          podcast_id: string
          similarity: number
          slug: string
          title: string
        }[]
      }
      match_podcasts_by_embedding: {
        Args: {
          p_embedding: string
          p_lang?: string
          p_limit?: number
          p_model?: string
        }
        Returns: {
          category: string
          display_title: string
          id: string
          image_url: string
          podiverzum_rank: number
          shadow_rank_tier: string
          similarity: number
          slug: string
          title: string
        }[]
      }
      match_user_episodes: {
        Args: { p_freshness_days?: number; p_limit?: number; p_user: string }
        Returns: {
          episode_id: string
          podcast_id: string
          similarity: number
        }[]
      }
      merge_ai_spend: {
        Args: {
          p_calls?: number
          p_day: string
          p_delta: Json
          p_total_amount?: number
        }
        Returns: undefined
      }
      merge_duplicate_podcasts: {
        Args: { _canonical_id: string; _duplicate_id: string; _reason?: string }
        Returns: Json
      }
      merge_organization_into_v1: {
        Args: { _dst: string; _note?: string; _src: string }
        Returns: Json
      }
      merge_organizations: {
        Args: { p_dst: string; p_note?: string; p_src: string }
        Returns: Json
      }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      normalize_entity_alias: { Args: { input: string }; Returns: string }
      normalize_podcast_title: { Args: { s: string }; Returns: string }
      normalize_rss_url: { Args: { _url: string }; Returns: string }
      note_youtube_discovery_search_block_v1: {
        Args: { p_owner: string; p_reason: string }
        Returns: boolean
      }
      org_brand_key_v1: { Args: { _normalized: string }; Returns: string }
      org_name_key_v1: { Args: { _s: string }; Returns: string }
      org_quality_hold_verdict_v1: {
        Args: {
          _astra: Json
          _internal: boolean
          _manually_seeded: boolean
          _org_type: string
          _released_at: string
          _review_status: string
          _score: number
          _summary: string
          _wiki_status: string
        }
        Returns: string
      }
      patch_legacy_editorial_review_item_v1: {
        Args: {
          p_episode: string
          p_expected: string
          p_job: string
          p_patch: Json
          p_token: string
        }
        Returns: boolean
      }
      patch_promo_editorial_review_item_v1: {
        Args: {
          p_episode: string
          p_expected: string
          p_job: string
          p_patch: Json
          p_token: string
        }
        Returns: boolean
      }
      patch_promo_editorial_review_items_v1: {
        Args: { p_changes: Json; p_job: string; p_token: string }
        Returns: number
      }
      pending_youtube_transcript_candidates: {
        Args: {
          p_limit?: number
          p_min_match_score?: number
          p_require_caption?: boolean
        }
        Returns: {
          episode_id: string
          match_score: number
          podcast_id: string
          validation_reason: Json
          youtube_caption_available: boolean
          youtube_description: string
          youtube_duration_seconds: number
          youtube_video_id: string
        }[]
      }
      people_alpha_letter_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          count: number
          letter: string
        }[]
      }
      person_blind_benchmark_step_v1: {
        Args: { p_action: string; p_payload?: Json; p_token?: string }
        Returns: Json
      }
      person_canonical_identity_id_v1: {
        Args: { p_id: string }
        Returns: string
      }
      person_context_alias_in_text_v1: {
        Args: { _episode: string; _person: string; _text: string }
        Returns: boolean
      }
      person_credit_name_in_text_v1:
        | { Args: { _folded: string; _name: string }; Returns: boolean }
        | {
            Args: { _any_suffix: boolean; _folded: string; _name: string }
            Returns: boolean
          }
      person_episode_credit_capture_v1: {
        Args: {
          _description: string
          _pattern: string
          _title: string
          _title_pattern: string
        }
        Returns: string
      }
      person_episode_credit_decide_v1: {
        Args: { _episode: string; _person: string }
        Returns: Json
      }
      person_episode_credit_pair_ok_v1: {
        Args: { _episode: string; _outcome: string; _person: string }
        Returns: boolean
      }
      person_episodes: {
        Args: { _limit?: number; _person_id: string }
        Returns: {
          ai_summary: string
          audio_url: string
          companies: string[]
          confidence: number
          display_title: string
          final_relevance_score: number
          id: string
          image_url: string
          mention_type: string
          mentioned: string[]
          people: string[]
          podcast_category: string
          podcast_display_title: string
          podcast_featured: boolean
          podcast_id: string
          podcast_image_url: string
          podcast_rank: number
          podcast_rank_label: string
          podcast_rss_status: string
          podcast_slug: string
          podcast_title: string
          published_at: string
          relevance_status: string
          role_type: string
          slug: string
          tickers: string[]
          title: string
          topics: string[]
          validation_source: string
        }[]
      }
      person_evidence_pilot_select_v1: {
        Args: { _policy: string; _seed: string }
        Returns: Json
      }
      person_evidence_source_v1: {
        Args: { _episode: string; _person: string }
        Returns: Json
      }
      person_has_verified_link_v1: {
        Args: { p_except_episode_id?: string; p_person_id: string }
        Returns: boolean
      }
      person_host_rule_episode_contradiction_v1: {
        Args: { _episode: string }
        Returns: string
      }
      person_judge_run_lease: {
        Args: { _release?: boolean; _token: string }
        Returns: boolean
      }
      person_judge_source: {
        Args: { _episode: string; _person: string }
        Returns: Json
      }
      person_judge_source_with_hash: {
        Args: { _episode: string; _person: string }
        Returns: Json
      }
      person_judge_telemetry: { Args: { _patch: Json }; Returns: undefined }
      person_link_trusted_v1: {
        Args: { p_person_id: string; p_validation_source: string }
        Returns: boolean
      }
      person_name_forms_hu_v1: {
        Args: { _name: string }
        Returns: {
          form: string
        }[]
      }
      person_name_in_text_hu_v1: {
        Args: { _allow_single?: boolean; _name: string; _text: string }
        Returns: boolean
      }
      person_name_variant_context_ok_v1: {
        Args: { _episode: string; _person: string }
        Returns: boolean
      }
      person_openai_batch_candidates: {
        Args: {
          _limit: number
          _offset?: number
          _person_ids?: string[]
          _role?: string
        }
        Returns: {
          episode_id: string
          identity_risk: boolean
          is_public_person: boolean
          person_id: string
          published_at: string
        }[]
      }
      person_page_fetch_targets_v1: {
        Args: { _limit: number; _skip_domains: string[] }
        Returns: {
          episode_id: string
          pairs: number
          podcast_description: string
          rss_description: string
          title: string
          url: string
        }[]
      }
      person_page_has_search_traffic_v1: {
        Args: { p_slug: string }
        Returns: boolean
      }
      person_pair_dispositions_tick_v1: {
        Args: { _limit?: number }
        Returns: Json
      }
      person_review_recorded_v1: {
        Args: { p_validation_source: string }
        Returns: boolean
      }
      person_review_tick_active: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      person_role_label_anchor_v1: {
        Args: { _person: string; _podcast: string; _quote: string }
        Returns: Json
      }
      person_role_label_block_v1: {
        Args: { _episode: string; _person: string }
        Returns: string
      }
      person_role_label_candidates_v1: {
        Args: { _after_episode: string; _after_person: string; _limit: number }
        Returns: Json
      }
      person_role_label_platform_v1: {
        Args: { _episode: string; _podcast: string; _published: string }
        Returns: {
          sig: string
          sp_src: Json
          sp_text: string
          yt_src: Json
          yt_text: string
        }[]
      }
      person_role_label_source_hash_v1:
        | {
            Args: {
              _aliases: string[]
              _description: string
              _name: string
              _page: string
              _title: string
            }
            Returns: string
          }
        | {
            Args: {
              _aliases: string[]
              _description: string
              _name: string
              _page: string
              _platform_sig: string
              _title: string
            }
            Returns: string
          }
      person_text_fold_v1: { Args: { _t: string }; Returns: string }
      pipeline_catchup_caller_allowed_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      pipeline_catchup_plan_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pipeline_catchup_restore_group_v1: {
        Args: { p_group: string; p_reason: string; p_state: Json }
        Returns: Json
      }
      pipeline_catchup_tick_v1: {
        Args: { p_force_end?: boolean }
        Returns: Json
      }
      pipeline_health_item_v1: {
        Args: {
          p_backlog?: number
          p_backlog_label?: string
          p_controls_key: string
          p_cron_pattern: string
          p_name: string
          p_progress_key: string
        }
        Returns: Json
      }
      pipeline_runner_health_item_v1: {
        Args: {
          p_backlog: number
          p_backlog_label: string
          p_cron_pattern: string
          p_expected_every: string
          p_name: string
          p_paused_reason?: string
          p_runner: string
        }
        Returns: Json
      }
      podcast_discovery_match_known_v1: {
        Args: { p_candidates: Json }
        Returns: Json
      }
      podcast_discovery_patch_state_v1: {
        Args: { p_lane: string; p_patch: Json }
        Returns: Json
      }
      podcast_discovery_sync_staged_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      podcast_discovery_upsert_leads_v1: {
        Args: { p_leads: Json }
        Returns: Json
      }
      podcast_embed_due_v2: {
        Args: { _refresh_days?: number; _version?: number }
        Returns: {
          id: string
          ord: number
          podiverzum_rank: number
          rank_order: number
          reason: string
        }[]
      }
      podcast_episode_counts: {
        Args: { _ids: string[] }
        Returns: {
          episode_count: number
          podcast_id: string
        }[]
      }
      prewarm_search_indexes: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      promo_editorial_expiry_v1: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      promo_editorial_read_inputs_v1: {
        Args: { p_ids: string[] }
        Returns: Json
      }
      promo_editorial_review_allowed_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      promo_editorial_review_input_v1: {
        Args: { p_after_edit?: boolean; p_episode: string }
        Returns: Json
      }
      promo_editorial_review_may_submit_v1: {
        Args: { p_job: string; p_token: string }
        Returns: boolean
      }
      promo_editorial_status_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      promo_unified_account_ok_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      prune_ai_call_audit: {
        Args: { _batch?: number; _keep_days?: number }
        Returns: number
      }
      publisher_domain_label_v1: {
        Args: { _url_or_host: string }
        Returns: string
      }
      publisher_name_key_v1: { Args: { _s: string }; Returns: string }
      publisher_transcript_exact_current_v1: {
        Args: { p_episode_ids?: string[] }
        Returns: {
          content_hash: string
          episode_id: string
          transcript_id: string
        }[]
      }
      publisher_transcript_exact_index_targets_v1: {
        Args: { p_limit?: number }
        Returns: {
          episode_id: string
        }[]
      }
      purge_search_query_cache: {
        Args: { older_than_days?: number }
        Returns: number
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      reap_ai_stale_locks: {
        Args: { _older_than_minutes?: number }
        Returns: number
      }
      reap_deep_hydration_stale: {
        Args: { _older_than_minutes?: number }
        Returns: number
      }
      recommendation_has_content_bridge: {
        Args: {
          p_candidate_companies: string[]
          p_candidate_people: string[]
          p_candidate_topics: string[]
          p_source_companies: string[]
          p_source_people: string[]
          p_source_topics: string[]
        }
        Returns: boolean
      }
      recommendation_has_topic_bridge: {
        Args: { p_candidate_topics: string[]; p_source_topics: string[] }
        Returns: boolean
      }
      recommendation_is_compatible: {
        Args: {
          p_candidate_group: string
          p_has_topic_bridge: boolean
          p_similarity: number
          p_source_group: string
        }
        Returns: boolean
      }
      recommendation_is_compatible_v2: {
        Args: {
          p_candidate_group: string
          p_entity_bridge: boolean
          p_shared_topics: number
          p_similarity: number
          p_source_group: string
        }
        Returns: boolean
      }
      recommendation_text_group: {
        Args: {
          p_category: string
          p_podcast_title: string
          p_title: string
          p_topics: string[]
        }
        Returns: string
      }
      recommendation_topic_overlap: {
        Args: { p_a: string[]; p_b: string[] }
        Returns: number
      }
      recompute_mood_recommended_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          count: number
          mood_slug: string
          weak: boolean
        }[]
      }
      recompute_org_gated_counts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      recompute_person_archival_evidence: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      recompute_person_collision_flags: {
        Args: Record<PropertyKey, never>
        Returns: {
          flagged_ambiguous: number
          flagged_duplicate: number
          flagged_review: number
          total_scanned: number
        }[]
      }
      recompute_person_gated_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          single_ep_count: number
          updated_count: number
          zero_ep_count: number
        }[]
      }
      recompute_person_persona_flags: {
        Args: Record<PropertyKey, never>
        Returns: {
          topic_figure_count: number
          topic_only_count: number
          updated_count: number
        }[]
      }
      recompute_person_role_counts: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      recompute_topic_cluster_counts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      record_episode_interaction: {
        Args: { p_episode_id: string; p_kind: string; p_source?: string }
        Returns: undefined
      }
      record_episode_page_evidence_v1: {
        Args: { _rows: Json }
        Returns: number
      }
      record_person_role_label_results_v1: {
        Args: { _rows: Json }
        Returns: number
      }
      record_search_cache_hit_v1: {
        Args: { p_q_norm: string }
        Returns: undefined
      }
      refresh_episode_topic_label_stats: {
        Args: { p_min_count?: number }
        Returns: number
      }
      refresh_episodes_search_text_batch: {
        Args: { _limit?: number }
        Returns: Json
      }
      refresh_homepage_feed: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_people_hub_score: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      refresh_people_hub_score_for: {
        Args: { _person_ids: string[] }
        Returns: Json
      }
      refresh_person_activation_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      refresh_person_episode_counts_v1: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      refresh_person_openai_batch_candidate_pool_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      refresh_person_show_credits_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      refresh_podcast_publishers_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      refresh_reddit_name_index: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      refresh_search_golden_queries_from_catalog: {
        Args: { p_limit_per_type?: number; p_popular_limit?: number }
        Returns: Json
      }
      refresh_search_golden_queries_from_external_demand: {
        Args: { p_chart_limit?: number; p_seed_limit?: number }
        Returns: Json
      }
      refresh_user_taste_vec: { Args: { p_user: string }; Returns: undefined }
      release_episode_source_changes_v1: {
        Args: { p_items: Json; p_lease_token: string }
        Returns: number
      }
      release_org_quality_hold_internal_v1: {
        Args: { _org_id: string; _reason: string; _run_id: string }
        Returns: boolean
      }
      release_org_quality_holds_v1: {
        Args: { _hold_run_id?: string; _org_ids?: string[]; _reason?: string }
        Returns: Json
      }
      release_person_openai_batch_job: {
        Args: { _job: string }
        Returns: number
      }
      release_person_source_lane_v1: {
        Args: { _lane: string; _token: string }
        Returns: undefined
      }
      release_podcast_discovery_run_v1: {
        Args: { p_owner: string }
        Returns: undefined
      }
      release_stale_person_mention_claims_v1: {
        Args: { _dry_run?: boolean }
        Returns: Json
      }
      release_youtube_scout_run_v1: {
        Args: { p_owner: string }
        Returns: undefined
      }
      repair_person_roster_origins_v1: {
        Args: { _dry_run?: boolean; _limit?: number; _token: string }
        Returns: Json
      }
      requeue_legacy_clean_text_v4_backfill: {
        Args: { _limit?: number; _tiers?: string[] }
        Returns: Json
      }
      requeue_legacy_editorial_extension_base_v1: {
        Args: { p_ids: string[] }
        Returns: Json
      }
      requeue_legacy_editorial_extension_v1: {
        Args: { p_ids: string[] }
        Returns: Json
      }
      reserve_clean_text_astra_review_v1: {
        Args: {
          p_items: Json
          p_model: string
          p_prompt_version: string
          p_reserve_usd: number
        }
        Returns: Json
      }
      reserve_clean_text_legacy_ai_review_v1: {
        Args: { p_items: Json; p_model: string; p_prompt_version: string }
        Returns: Json
      }
      reserve_entity_description_cost_v1: {
        Args: { _amount: number; _job: string; _requests: number }
        Returns: Json
      }
      reserve_legacy_editorial_review_v1: {
        Args: { p_amount: number; p_job: string; p_token: string }
        Returns: boolean
      }
      reserve_person_openai_batch_cost: {
        Args: { _amount: number; _job: string; _requests: number }
        Returns: Json
      }
      reserve_promo_editorial_review_v1: {
        Args: {
          p_amount: number
          p_job: string
          p_second: number
          p_stage: string
          p_token: string
        }
        Returns: boolean
      }
      reserve_search_quality_cost_v1: {
        Args: { p_amount: number; p_run_id: string }
        Returns: boolean
      }
      reserve_youtube_discovery_units_v1: {
        Args: { p_other: number; p_owner: string; p_searches: number }
        Returns: Json
      }
      resolve_canonical_entity_alias: {
        Args: { p_alias: string; p_entity_kind: string }
        Returns: {
          canonical_name: string
          canonical_slug: string
          entity_kind: string
          normalized_alias: string
          weight: number
        }[]
      }
      resolve_canonical_episode_by_id_v1: {
        Args: { p_episode_id: string }
        Returns: {
          canonical_episode_id: string
          canonical_episode_slug: string
          canonical_podcast_id: string
          canonical_podcast_slug: string
          is_aliased: boolean
        }[]
      }
      resolve_org_redirect_v1: { Args: { _slug: string }; Returns: string }
      resolve_person_name_variant_v1: {
        Args: { _episode?: string; _name: string }
        Returns: {
          canonical_name: string
          canonical_slug: string
          match_scope: string
          person_id: string
        }[]
      }
      resolve_person_redirect_v1: { Args: { p_slug: string }; Returns: string }
      resolve_podcast_redirect_v1: {
        Args: {
          p_episode_slug?: string
          p_page?: number
          p_podcast_slug: string
          p_year?: number
        }
        Returns: {
          canonical_episode_id: string
          canonical_episode_slug: string
          canonical_podcast_id: string
          canonical_podcast_slug: string
          reason: string
          redirect_path: string
        }[]
      }
      resolve_query_entities: {
        Args: { p_max?: number; p_q: string; p_threshold?: number }
        Returns: {
          display_name: string
          kind: string
          similarity: number
          slug: string
        }[]
      }
      restore_truncated_ai_summaries_batch_v1: {
        Args: { p_limit?: number }
        Returns: Json
      }
      restore_truncated_ai_summary_v1: {
        Args: { p_episode_id: string; p_job_id: string }
        Returns: string
      }
      retry_failed_seo_derivations_v1: {
        Args: { p_episode_ids: string[] }
        Returns: Json
      }
      revert_audio_source_repair_v1: {
        Args: {
          p_audit_id?: string
          p_batch_id?: string
          p_episode_id?: string
          p_reason?: string
        }
        Returns: Json
      }
      revert_podcast_canonical_mapping_v1: {
        Args: { p_alias_podcast_id: string }
        Returns: Json
      }
      revert_wiki_safe_match_v1: {
        Args: { _entity_id?: string; _run_id: string }
        Returns: number
      }
      rollback_clean_text_repair_v1: {
        Args: { p_batch_id: string }
        Returns: Json
      }
      rollback_entity_description_job_v1: {
        Args: { _job: string }
        Returns: number
      }
      rollback_existing_rss_quality_v1: {
        Args: { p_batch_id: string }
        Returns: Json
      }
      rollback_legacy_editorial_review_base_v1: {
        Args: { p_episode: string }
        Returns: string
      }
      rollback_legacy_editorial_review_v1: {
        Args: { p_episode: string }
        Returns: string
      }
      rollback_person_openai_batch_job: {
        Args: { _job: string }
        Returns: Json
      }
      rollback_promo_editorial_review_v1: {
        Args: { p_episode: string }
        Returns: string
      }
      rss_wave2_allowed_v1: { Args: { p_org: string }; Returns: boolean }
      rss_wave2_archive_current_v1: {
        Args: { p_job: string; p_org: string }
        Returns: {
          current_exact: boolean
          target_id: string
        }[]
      }
      rss_wave2_archive_note_v1: {
        Args: { p_job: string; p_org: string; p_receipt: Json; p_state: string }
        Returns: boolean
      }
      rss_wave2_archive_pending_v1: {
        Args: { p_limit: number; p_org: string }
        Returns: {
          job_id: string
        }[]
      }
      rss_wave2_archive_scope_v1: { Args: { p_org: string }; Returns: boolean }
      rss_wave2_archive_status_v1: { Args: { p_org: string }; Returns: Json }
      rss_wave2_canary_gate_v2: {
        Args: { p_first: string; p_org: string }
        Returns: boolean
      }
      rss_wave2_import_v1: {
        Args: {
          p_cost: number
          p_custom: string
          p_job: string
          p_result: Json
          p_status: string
        }
        Returns: boolean
      }
      rss_wave2_input_v1: {
        Args: { p_id: string; p_lane: string }
        Returns: Json
      }
      rss_wave2_inputs_v1: {
        Args: { p_ids: string[]; p_lane: string }
        Returns: Json[]
      }
      rss_wave2_reserve_v1: {
        Args: { p_job: string; p_lane: string; p_lines: Json; p_org: string }
        Returns: number
      }
      rss_wave2_settle_v1: { Args: { p_job: string }; Returns: number }
      rss_wave2_status_v1: { Args: Record<PropertyKey, never>; Returns: Json }
      rss_wave2_transition_v1: {
        Args: {
          p_batch?: string
          p_file?: string
          p_from: string
          p_job: string
          p_org: string
          p_to: string
        }
        Returns: boolean
      }
      runner_pause_reason_v1: { Args: { p_runner: string }; Returns: string }
      sample_search_quality_rec_seeds_v1: {
        Args: { p_per_category?: number; p_salt?: string }
        Returns: string[]
      }
      search_backfill_batch: {
        Args: { _batch?: number; _table: string }
        Returns: number
      }
      search_clean_text_name_candidates: {
        Args: { p_limit?: number; p_tsquery: string }
        Returns: {
          cleaned_text: string
          episode_id: string
        }[]
      }
      search_episode_chunks: {
        Args: {
          candidate_pool?: number
          match_count?: number
          query_embedding: string
        }
        Returns: {
          best_source: string
          chunk_idx: number
          chunking_method: string
          content_snippet: string
          episode_id: string
          segment_end_idx: number
          segment_start_idx: number
          similarity: number
          source_transcript_model: string
          timestamp_end_seconds: number
          timestamp_start_seconds: number
        }[]
      }
      search_episodes_hybrid: {
        Args: {
          alpha_lex?: number
          entity_terms?: string[]
          lang?: string
          limit_n?: number
          p_decay_lambda?: number
          phrase_terms?: string[]
          q: string
          q_embedding?: string
          required_terms?: string[]
        }
        Returns: {
          episode_id: string
          lex_rank: number
          score: number
          sem_rank: number
        }[]
      }
      search_episodes_recent_checked_v1: {
        Args: { p_since: string; q: string; q_embedding: string }
        Returns: {
          episode_id: string
          lex_rank: number
          result_count: number
          score: number
          sem_rank: number
        }[]
      }
      search_episodes_recent_pilot_v1: {
        Args: { p_since: string; q: string; q_embedding: string }
        Returns: {
          episode_id: string
          lex_rank: number
          score: number
          sem_rank: number
        }[]
      }
      search_episodes_recent_v1: {
        Args: {
          alpha_lex?: number
          lang?: string
          limit_n?: number
          p_since?: string
          q: string
          q_embedding?: string
        }
        Returns: {
          episode_id: string
          lex_rank: number
          score: number
          sem_rank: number
        }[]
      }
      search_publisher_transcript_exact_v1: {
        Args: { p_limit?: number; p_tokens: string[] }
        Returns: {
          episode_id: string
        }[]
      }
      search_swipe_anchors: {
        Args: { p_limit?: number; p_query: string }
        Returns: {
          id: string
          image_url: string
          kind: string
          name: string
          rank: number
          slug: string
          subtitle: string
        }[]
      }
      search_transcript_lexical_v1: {
        Args: {
          p_episode_ids?: string[]
          p_limit?: number
          p_prefix_last?: boolean
          p_query: string
        }
        Returns: {
          chunk_hits: number
          episode_id: string
          first_char: number
          source_class: string
        }[]
      }
      seed_audio_source_repair_queue_30d_v1: {
        Args: { p_days?: number; p_limit?: number }
        Returns: number
      }
      seed_episode_enrichment_pilot_v1: {
        Args: { p_limit?: number; p_token: string }
        Returns: Json
      }
      seed_legacy_editorial_review_v1: {
        Args: { p_rows: Json }
        Returns: number
      }
      select_changed_embed_episode_candidates_v1: {
        Args: { _limit: number }
        Returns: {
          ai_summary: string
          clean_text: string
          companies: string[]
          display_title: string
          id: string
          ingredients: string[]
          people: string[]
          podcast_category: string
          podcast_display_title: string
          podcast_id: string
          podcast_title: string
          seo_description: string
          stored_hash: string
          tickers: string[]
          title: string
          topics: string[]
        }[]
      }
      select_classifier_candidates: {
        Args: { p_limit?: number; p_taxonomy_version?: string }
        Returns: {
          episode_id: string
          podcast_id: string
        }[]
      }
      select_embed_candidates: {
        Args: { _limit: number; _model: string; _tiers: string[] }
        Returns: {
          category: string
          description: string
          display_title: string
          id: string
          rank_label: string
          seo_description: string
          shadow_rank_components: Json
          title: string
        }[]
      }
      select_embed_chunks_candidates: {
        Args: { _limit: number; _model: string }
        Returns: {
          ai_summary: string
          clean_source_hash: string
          cleaned_text: string
          cleaner_method: string
          companies: string[]
          description: string
          display_title: string
          id: string
          ingredients: string[]
          people: string[]
          podcast_display_title: string
          podcast_id: string
          podcast_language: string
          podcast_tier: string
          podcast_title: string
          tickers: string[]
          title: string
          topics: string[]
          transcript_hash: string
          transcript_model: string
          transcript_segments: Json
        }[]
      }
      select_embed_episode_candidates: {
        Args: { _limit: number; _model: string }
        Returns: {
          ai_summary: string
          companies: string[]
          description: string
          display_title: string
          id: string
          ingredients: string[]
          people: string[]
          podcast_category: string
          podcast_display_title: string
          podcast_id: string
          podcast_title: string
          seo_description: string
          tickers: string[]
          title: string
          topics: string[]
        }[]
      }
      select_embed_episode_candidates_v2: {
        Args: { _limit: number }
        Returns: {
          ai_summary: string
          clean_text: string
          companies: string[]
          display_title: string
          id: string
          ingredients: string[]
          people: string[]
          podcast_category: string
          podcast_display_title: string
          podcast_id: string
          podcast_title: string
          seo_description: string
          tickers: string[]
          title: string
          topics: string[]
        }[]
      }
      select_embed_episode_candidates_v3: {
        Args: { _limit: number }
        Returns: {
          ai_summary: string
          clean_text: string
          companies: string[]
          display_title: string
          id: string
          ingredients: string[]
          people: string[]
          podcast_category: string
          podcast_display_title: string
          podcast_id: string
          podcast_title: string
          seo_description: string
          tickers: string[]
          title: string
          topics: string[]
        }[]
      }
      select_podcast_embed_candidates_v2: {
        Args: { _limit?: number; _refresh_days?: number; _version?: number }
        Returns: {
          id: string
          reason: string
        }[]
      }
      select_reembed_episode_candidates_v1: {
        Args: { _before: string; _limit: number; _published_before?: string }
        Returns: {
          ai_summary: string
          clean_text: string
          companies: string[]
          display_title: string
          id: string
          ingredients: string[]
          people: string[]
          podcast_category: string
          podcast_display_title: string
          podcast_id: string
          podcast_title: string
          published_at: string
          seo_description: string
          tickers: string[]
          title: string
          topics: string[]
        }[]
      }
      seo_legacy_trim_280_v1: { Args: { p: string }; Returns: string }
      seo_legacy_trim_280_v2: { Args: { p: string }; Returns: string }
      set_categorize_runner_schedule: {
        Args: { _schedule: string }
        Returns: string
      }
      set_deep_hydration_schedule: {
        Args: { _schedule: string }
        Returns: undefined
      }
      set_embed_episode_chunks_schedule: {
        Args: { _schedule: string }
        Returns: Json
      }
      set_embed_episode_schedule: {
        Args: { _schedule: string }
        Returns: undefined
      }
      set_embed_schedule: { Args: { _schedule: string }; Returns: undefined }
      set_incremental_refresh_command: {
        Args: { _command: string }
        Returns: undefined
      }
      set_incremental_refresh_schedule: {
        Args: { _schedule: string }
        Returns: undefined
      }
      set_pi_dump_process_schedule: {
        Args: { pending_count: number }
        Returns: string
      }
      set_podcast_dedup_schedule: {
        Args: { _schedule: string }
        Returns: undefined
      }
      set_rss_hunter_schedule: {
        Args: { _schedule: string }
        Returns: undefined
      }
      set_rss_self_healing_command: {
        Args: { _active?: boolean; _command: string; _schedule?: string }
        Returns: undefined
      }
      set_runner_cron: {
        Args: { p_job_name: string; p_schedule: string }
        Returns: string
      }
      set_seo_enrich_runner_schedule: {
        Args: { _schedule: string }
        Returns: undefined
      }
      set_title_cleanup_schedule: {
        Args: { _schedule: string }
        Returns: undefined
      }
      settle_clean_text_astra_review_v1: {
        Args: {
          p_actual_usd: number
          p_call_id: string
          p_error: string
          p_input_tokens: number
          p_items: Json
          p_output_tokens: number
          p_status: string
        }
        Returns: Json
      }
      settle_clean_text_legacy_ai_review_v1: {
        Args: {
          p_actual_usd: number
          p_decision: Json
          p_error: string
          p_id: string
          p_input_tokens: number
          p_output_tokens: number
          p_status: string
          p_validation: Json
        }
        Returns: boolean
      }
      settle_legacy_editorial_review_v1: {
        Args: {
          p_complete: boolean
          p_cost: number
          p_job: string
          p_token: string
        }
        Returns: number
      }
      settle_promo_editorial_review_v1: {
        Args: {
          p_complete: boolean
          p_cost: number
          p_job: string
          p_token: string
        }
        Returns: number
      }
      settle_search_quality_cost_v1: {
        Args: { p_delta: number; p_run_id: string }
        Returns: undefined
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      similar_episodes: {
        Args: { p_episode_id: string; p_limit?: number }
        Returns: {
          ai_summary: string
          audio_url: string
          description: string
          display_title: string
          episode_id: string
          podcast_category: string
          podcast_display_title: string
          podcast_id: string
          podcast_image_url: string
          podcast_slug: string
          podcast_title: string
          podiverzum_rank: number
          published_at: string
          rank_label: string
          related_reason: string
          similarity: number
          slug: string
          summary: string
          title: string
          topics: string[]
        }[]
      }
      similar_podcasts: {
        Args: { p_limit?: number; p_podcast_id: string }
        Returns: {
          apple_url: string
          category: string
          description: string
          display_title: string
          featured: boolean
          id: string
          image_url: string
          podiverzum_rank: number
          rank_label: string
          rss_status: string
          similarity: number
          slug: string
          spotify_url: string
          summary: string
          title: string
          website_url: string
          youtube_url: string
        }[]
      }
      slug_with_suffix: { Args: { base: string; n: number }; Returns: string }
      smart_player_discover: {
        Args: { p_episode_id: string; p_limit?: number }
        Returns: {
          audio_url: string
          best_char_start: number
          best_chunk_idx: number
          display_title: string
          episode_id: string
          image_url: string
          match_kind: string
          podcast_display_title: string
          podcast_id: string
          podcast_image_url: string
          podcast_slug: string
          podcast_title: string
          published_at: string
          seek_seconds: number
          shared_orgs: string[]
          shared_persons: string[]
          shared_topics: string[]
          similarity: number
          slug: string
          snippet: string
          sort_score: number
          title: string
          why_label: string
        }[]
      }
      start_existing_rss_backfill_v1: {
        Args: {
          _confirm: string
          _max_rows: number
          _mode: string
          _run_id: string
        }
        Returns: Json
      }
      start_pipeline_catchup_v1: {
        Args: { p_hours?: number; p_reason?: string }
        Returns: Json
      }
      start_search_quality_drain_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      status_existing_rss_backfill_v1: {
        Args: { _run_id: string }
        Returns: Json
      }
      stop_search_quality_drain_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      suggest_token_corrections: {
        Args: { p_tokens: string[] }
        Returns: {
          df: number
          similarity: number
          suggestion: string
          token: string
        }[]
      }
      take_public_ai_call_v1: { Args: { p_kind: string }; Returns: boolean }
      text_sentence_excerpt_v1: {
        Args: { p: string; p_max: number }
        Returns: string
      }
      token_idf: {
        Args: { p_tokens: string[] }
        Returns: {
          df: number
          token: string
        }[]
      }
      top_episodes_all_time: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_one_per_podcast?: boolean
          p_podcast_slug?: string
        }
        Returns: {
          chart_appearances: number
          episode_id: string
          episode_image: string
          episode_slug: string
          episode_title: string
          podcast_id: string
          podcast_image: string
          podcast_slug: string
          podcast_title: string
          popularity_score: number
          published_at: string
          rank_label: string
          view_count: number
          youtube_video_id: string
        }[]
      }
      top_unmapped_episode_topics: {
        Args: { p_limit?: number; p_min_count?: number }
        Returns: {
          mentions: number
          name: string
        }[]
      }
      topic_episode_answers: {
        Args: { _limit?: number; _topic_id: string }
        Returns: {
          anchor: string
          answer: string
          answer_id: string
          episode_id: string
          episode_slug: string
          episode_title: string
          podcast_slug: string
          podcast_title: string
          question: string
        }[]
      }
      topic_episodes: {
        Args: { _limit?: number; _slug?: string; _topic_id: string }
        Returns: {
          ai_summary: string
          audio_url: string
          companies: string[]
          display_title: string
          id: string
          image_url: string
          mentioned: string[]
          people: string[]
          podcast_category: string
          podcast_display_title: string
          podcast_featured: boolean
          podcast_id: string
          podcast_image_url: string
          podcast_rank: number
          podcast_rank_label: string
          podcast_rss_status: string
          podcast_slug: string
          podcast_title: string
          published_at: string
          slug: string
          source: string
          tickers: string[]
          title: string
          topics: string[]
        }[]
      }
      transcript_lexical_index_targets_v1: {
        Args: { p_limit?: number }
        Returns: {
          episode_id: string
        }[]
      }
      transcript_person_evidence_dry_run_v1: {
        Args: { p_episode_ids: string[] }
        Returns: {
          episode_id: string
          identity_ambiguous: boolean
          mention_id: string
          mention_type: string
          name_tokens: number
          person_id: string
          relevance_status: string
          role_type: string
          transcript_hits: number
          transcript_indexed: boolean
        }[]
      }
      transcript_source_class_v1: { Args: { p_model: string }; Returns: string }
      trendradar_backfill_same_attribution_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      trendradar_backoff_v1: {
        Args: {
          p_attempts: number
          p_base_minutes: number
          p_cap_minutes: number
        }
        Returns: string
      }
      trendradar_can_rank_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      trendradar_claim_batch_v1: {
        Args: { p_lease_seconds?: number; p_limit: number }
        Returns: {
          episode_id: string
          podcast_id: string
          youtube_video_id: string
        }[]
      }
      trendradar_cleanup_v1: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      trendradar_coverage_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      trendradar_daily_archive_tick_v1: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      trendradar_daily_compute_v1: {
        Args: { p_day: string; p_now?: string }
        Returns: Json
      }
      trendradar_daily_refresh_v1: { Args: { p_day: string }; Returns: Json }
      trendradar_daily_top_v1: {
        Args: { p_day: string; p_limit?: number }
        Returns: Json
      }
      trendradar_discovery_begin_v1: {
        Args: { p_lease_seconds?: number }
        Returns: Json
      }
      trendradar_discovery_ctl_int_v1: {
        Args: { p_def: number; p_key: string; p_max: number; p_min: number }
        Returns: number
      }
      trendradar_discovery_finish_v1: {
        Args: { p_patch: Json; p_token: string }
        Returns: Json
      }
      trendradar_discovery_metrics_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      trendradar_dispatch_http_v1: {
        Args: {
          body?: Json
          headers?: Json
          p_attempt_token: string
          p_runner: string
          p_scheduled_for: string
          params?: Json
          timeout_milliseconds?: number
          url: string
        }
        Returns: number
      }
      trendradar_feed_claim_v1: {
        Args: { p_limit: number }
        Returns: {
          feed_baselined: boolean
          feed_etag: string
          feed_last_modified: string
          feed_last_success_at: string
          youtube_channel_id: string
        }[]
      }
      trendradar_feed_next_v1: {
        Args: { p_channel: string; p_interval_minutes: number }
        Returns: string
      }
      trendradar_feed_result_v1: { Args: { p_rows: Json }; Returns: Json }
      trendradar_finish_run_v1: { Args: { p_patch: Json }; Returns: Json }
      trendradar_inventory_ingest_v1: {
        Args: { p_channel: string; p_items: Json; p_source: string }
        Returns: Json
      }
      trendradar_metadata_block_v1: {
        Args: { p_reason: string }
        Returns: undefined
      }
      trendradar_metadata_reserve_v1: {
        Args: { p_token: string; p_units: number }
        Returns: Json
      }
      trendradar_milestone_claim_v1: {
        Args: { p_lease_seconds?: number; p_limit: number }
        Returns: {
          attempts: number
          due_at: string
          id: number
          milestone_hours: number
          youtube_video_id: string
        }[]
      }
      trendradar_milestone_claim_v2: {
        Args: { p_lease_seconds?: number; p_limit: number }
        Returns: Json
      }
      trendradar_milestone_enroll_due_v1: {
        Args: { p_limit?: number }
        Returns: Json
      }
      trendradar_milestone_enroll_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      trendradar_milestone_finish_run_v1: {
        Args: { p_patch: Json }
        Returns: Json
      }
      trendradar_milestone_grace_v1: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      trendradar_milestone_hours_v1: {
        Args: { p_kind: string }
        Returns: number[]
      }
      trendradar_milestone_record_v1: { Args: { p_rows: Json }; Returns: Json }
      trendradar_milestone_record_v2: {
        Args: { p_rows: Json; p_token: string }
        Returns: Json
      }
      trendradar_milestone_seed_from_snapshots_v1: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      trendradar_ranking_v1: {
        Args: {
          p_category?: string
          p_limit?: number
          p_max_baseline?: number
          p_min_extra?: number
          p_min_views?: number
          p_one_per_podcast?: boolean
          p_period_days?: number
          p_search?: string
          p_window?: number
        }
        Returns: {
          baseline_median: number
          category: string
          comparators: number
          episode_slug: string
          episode_title: string
          extra_views: number
          observed_ratio: number
          podcast_slug: string
          podcast_title: string
          spike_score: number
          views_at_window: number
          youtube_published_at: string
          youtube_title: string
          youtube_video_id: string
        }[]
      }
      trendradar_raw_recent_v1: {
        Args: {
          p_days?: number
          p_limit?: number
          p_offset?: number
          p_search?: string
        }
        Returns: {
          category: string
          episode_slug: string
          episode_title: string
          observed_at: string
          podcast_slug: string
          podcast_title: string
          view_count: number
          youtube_published_at: string
          youtube_title: string
          youtube_video_id: string
        }[]
      }
      trendradar_record_snapshots_v1: {
        Args: { p_rows: Json }
        Returns: number
      }
      trendradar_resolve_language_conflict_v1: {
        Args: {
          p_evidence: Json
          p_expected_language: string
          p_expected_updated_at: string
          p_podcast_id: string
          p_reason: string
        }
        Returns: Json
      }
      trendradar_retention_days_v1: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      trendradar_review_allowed_v1: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      trendradar_run_slot_begin_v1: {
        Args: {
          p_attempt_token?: string
          p_pipeline_run_id?: string
          p_runner: string
          p_scheduled_for?: string
        }
        Returns: Json
      }
      trendradar_run_slot_finish_v1: {
        Args: {
          p_attempt_token: string
          p_error?: string
          p_outcome: string
          p_runner: string
          p_scheduled_for: string
        }
        Returns: Json
      }
      trendradar_runner_unhealthy_v1: {
        Args: { p_runner: string }
        Returns: boolean
      }
      trendradar_schedule_health_admin_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      trendradar_schedule_health_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      trendradar_schedule_slot_v1: {
        Args: { p_at?: string; p_runner: string }
        Returns: string
      }
      trendradar_schedule_tick_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      trendradar_series_rule_save_v1: {
        Args: { p_expected_revision?: number; p_rule: Json }
        Returns: Json
      }
      trendradar_series_title_matches_v1: {
        Args: { p_marker: string; p_title: string }
        Returns: boolean
      }
      trendradar_series_words_v1: { Args: { p_text: string }; Returns: string }
      trendradar_stats_reserve_v1: {
        Args: { p_token: string; p_units: number }
        Returns: Json
      }
      trendradar_trusted_channels_v1: {
        Args: Record<PropertyKey, never>
        Returns: {
          c: string
          n: number
        }[]
      }
      trendradar_ts_v1: { Args: { p: string }; Returns: string }
      trendradar_undo_language_conflict_v1: {
        Args: { p_audit_id: number; p_reason: string }
        Returns: Json
      }
      trendradar_uploads_claim_v1: {
        Args: { p_limit: number }
        Returns: {
          page_token: string
          youtube_channel_id: string
        }[]
      }
      trendradar_uploads_page_v1: {
        Args: { p_channel: string; p_items: Json; p_next_token: string }
        Returns: Json
      }
      trendradar_uploads_result_v1: {
        Args: { p_channel: string; p_ok: boolean }
        Returns: undefined
      }
      trendradar_verify_apply_v1: { Args: { p_rows: Json }; Returns: Json }
      trendradar_verify_claim_v1: {
        Args: { p_limit: number }
        Returns: {
          youtube_channel_id: string
          youtube_video_id: string
        }[]
      }
      trendradar_video_block_reason_v1: {
        Args: {
          p_video: Omit<
            Database["public"]["Tables"]["trendradar_video_inventory"]["Row"],
            Database["public"]["Tables"]["trendradar_video_inventory"]["ComputedFields"]
          >
        }
        Returns: string
      }
      trendradar_video_fingerprint_v1: {
        Args: {
          p_video: Omit<
            Database["public"]["Tables"]["trendradar_video_inventory"]["Row"],
            Database["public"]["Tables"]["trendradar_video_inventory"]["ComputedFields"]
          >
        }
        Returns: string
      }
      trendradar_video_obs_claim_v1: {
        Args: { p_lease_seconds?: number; p_limit: number; p_token: string }
        Returns: Json
      }
      trendradar_video_obs_promote_v1: {
        Args: { p_limit?: number }
        Returns: Json
      }
      trendradar_video_obs_record_v1: { Args: { p_rows: Json }; Returns: Json }
      trendradar_video_obs_record_v2: {
        Args: { p_rows: Json; p_token: string }
        Returns: Json
      }
      trendradar_video_review_queue_v1: {
        Args: { p_limit?: number; p_offset?: number; p_status?: string }
        Returns: Json
      }
      trendradar_video_review_v1: {
        Args: {
          p_evidence?: Json
          p_expected_revision: number
          p_reason?: string
          p_rule_id?: string
          p_status: string
          p_video_id: string
        }
        Returns: Json
      }
      trendradar_video_source_matches_v1: {
        Args: { p_url: string; p_video: string }
        Returns: boolean
      }
      trendradar_watch_reconcile_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      trendradar_websub_bad_signature_v1: {
        Args: { p_channel: string }
        Returns: undefined
      }
      trendradar_websub_claim_v1: {
        Args: { p_limit: number; p_renew_before_hours?: number }
        Returns: {
          callback_token: string
          hub_secret: string
          renewal: boolean
          request_gen: number
          topic_url: string
          youtube_channel_id: string
        }[]
      }
      trendradar_websub_notify_v1: {
        Args: { p_channel: string; p_items: Json }
        Returns: Json
      }
      trendradar_websub_request_result_v1: {
        Args: { p_rows: Json }
        Returns: Json
      }
      trendradar_websub_verify_v1: {
        Args: { p_channel: string; p_lease_seconds: number; p_mode: string }
        Returns: boolean
      }
      unaccent: { Args: { "": string }; Returns: string }
      undo_ai_summary_restore_unstacked_v1: {
        Args: { p_episode_id: string }
        Returns: string
      }
      undo_ai_summary_restore_v1: {
        Args: { p_episode_id: string }
        Returns: string
      }
      undo_award_csernus_identity_v1: {
        Args: { _apply?: boolean; _run: string }
        Returns: Json
      }
      undo_award_reviewed_guest_pair_v1: {
        Args: { _apply?: boolean; _audit_id: number }
        Returns: Json
      }
      undo_award_topic_fixture_v1: {
        Args: { _audit_ids: number[]; _dry_run?: boolean; _run_id: string }
        Returns: Json
      }
      undo_episode_enrichment_item_v1: {
        Args: { p_episode: string; p_token: string }
        Returns: Json
      }
      undo_episode_summary_detail_repair_v1: {
        Args: { p_episode_id: string }
        Returns: string
      }
      undo_explicit_publisher_guest_labels_v1: {
        Args: {
          _dry_run?: boolean
          _limit?: number
          _repair_run_id: string
          _token: string
        }
        Returns: Json
      }
      undo_organization_merge_v1: { Args: { _log_id: string }; Returns: Json }
      undo_person_episode_credit_pairs_v1: {
        Args: { _episode_ids: string[]; _reason: string; _rule_id: string }
        Returns: Json
      }
      undo_person_host_identity_override_v1: {
        Args: {
          _dry_run?: boolean
          _limit?: number
          _repair_run_id: string
          _token: string
        }
        Returns: Json
      }
      undo_person_host_rule_pairs_v1: {
        Args: { _episode_ids: string[]; _reason: string; _rule_id: string }
        Returns: Json
      }
      undo_person_production_credit_v1: {
        Args: { _all?: boolean; _audit_ids: number[]; _by?: string }
        Returns: Json
      }
      undo_person_role_label_v1: {
        Args: { _all?: boolean; _audit_ids: number[]; _by?: string }
        Returns: Json
      }
      undo_person_roster_origins_v1: {
        Args: { _limit?: number; _run: string; _token: string }
        Returns: Json
      }
      undo_youtube_channel_evidence_confirm_v1: {
        Args: { p_podcast_id: string }
        Returns: Json
      }
      update_page_event_dwell: {
        Args: { _dwell_ms: number; _id: string }
        Returns: undefined
      }
      upsert_episode_youtube_links_v1: {
        Args: { p_rows: Json; p_winners?: Json }
        Returns: Json
      }
      upsert_scoped_person_alias: {
        Args: {
          p_alias_person_id: string
          p_canonical_person_id: string
          p_podcast_id: string
          p_reason?: string
        }
        Returns: Json
      }
      utf16_length_v1: { Args: { p: string }; Returns: number }
      verified_episode_person_ids_v1: {
        Args: { p_episode_id: string }
        Returns: string[]
      }
      verified_person_overlap_v1: {
        Args: { p_episode_id: string; p_source_person_ids: string[] }
        Returns: number
      }
      verified_related_chunk_candidates_v1: {
        Args: { p_source_id: string }
        Returns: {
          eid: string
          pid: string
          sim: number
        }[]
      }
      wave2_apply_exact_two_canary_v1: {
        Args: { p_approval_ref: string; p_episode: string }
        Returns: string
      }
      wave2_apply_show_category_15_v1: {
        Args: { p_approval: string; p_dry_run: boolean }
        Returns: Json
      }
      wave2_apply_title_bulk_v1: {
        Args: { p_approval_ref: string; p_dry_run?: boolean }
        Returns: Json
      }
      wave2_reconcile_zero_cost_exact_v2: {
        Args: { p_dry_run: boolean; p_manifest: Json; p_proof: Json }
        Returns: Json
      }
      wave2_refresh_show_category_episode_search_v1: {
        Args: { p_show: string }
        Returns: number
      }
      wave2_rollback_exact_two_canary_v1: {
        Args: { p_episode: string; p_rollback_ref: string }
        Returns: string
      }
      wave2_rollback_show_category_15_v1: {
        Args: { p_ref: string }
        Returns: Json
      }
      wave2_rollback_title_bulk_v1: {
        Args: { p_rollback_ref: string }
        Returns: Json
      }
      wave2_show_category_digest_v1: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      wave2_show_category_manifest_v1: {
        Args: Record<PropertyKey, never>
        Returns: {
          fingerprint: string
          id: string
          new_category: string
          old_category: string
          result_sha: string
        }[]
      }
      wave2_title_bulk_digest_v1: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      wave2_title_bulk_manifest_v1: {
        Args: Record<PropertyKey, never>
        Returns: {
          clean_hash: string
          fingerprint: string
          id: string
          old_fields_sha: string
          podcast_id: string
          result_sha: string
        }[]
      }
      wiki_safe_match_candidates_v1: {
        Args: { _kind: string; _limit: number; _policy: string }
        Returns: Json
      }
      wiki_safe_resolve_candidates_v1: {
        Args: { _base_policy: string; _limit: number; _policy: string }
        Returns: Json
      }
      youtube_source_quality_metrics_v1: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
