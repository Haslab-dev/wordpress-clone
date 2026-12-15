package storage

import (
	"os"
	"path/filepath"
)

type LocalStorage struct {
	RootDir string
}

func NewLocalStorage(rootDir string) (*LocalStorage, error) {
	if err := os.MkdirAll(rootDir, 0o755); err != nil {
		return nil, err
	}
	return &LocalStorage{RootDir: rootDir}, nil
}

func (s *LocalStorage) Save(key string, data []byte) error {
	target := s.PathFor(key)
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		return err
	}
	return os.WriteFile(target, data, 0o644)
}

func (s *LocalStorage) PathFor(key string) string {
	return filepath.Join(s.RootDir, filepath.Clean("/"+key))
}
